import { Group, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3 } from 'three'
import { MASCOT_LOOK } from '~/config/mascot-look'
import type { Artifact } from '~/types/artifact'
import type { MascotMotionConfig, MascotState } from '~/types/mascot'
import { MASCOT_STATES } from '~/types/mascot'
import { bodyRadius } from './geometry'
import { solveReach } from './ik'
import { createPose, NEUTRAL, POSE_KEYS, type Pose, type PoseKey, STATE_POSES } from './poses'
import { createCraft, createProp, type PresentableProp } from './props'
import { type ArmRig, disposeTree, type EyeRig, type LegRig, type MascotRig, placeEye } from './rig'
import { Spring } from './spring'
import { StateBlend } from './StateBlend'

const { clamp, damp, lerp } = MathUtils
const L = MASCOT_LOOK

/** Overrides for one hand. Each weight pulls the hand from the pose toward its target, in this order. */
export interface HandAction {
  /** Toward (x, y, z) in torso space. */
  free: number
  x: number
  y: number
  z: number
  /** Toward its grip on the prop. */
  prop: number
  /** Toward the edge of the HTML panel. */
  panel: number
}

/**
 * Everything a choreography can drive. It is a plain object so GSAP can tween
 * it directly; the engine reads it once per frame.
 */
export interface MascotAction {
  left: HandAction
  right: HandAction
  prop: { x: number; y: number; z: number; rx: number; ry: number; rz: number; scale: number; open: number; opacity: number }
  /** 0 while fetching something, 1 while showing it. Only matters in PRESENTING. */
  offer: number
  pocket: number
  turn: number
  lift: number
  squash: number
  lookPocket: number
  lookProp: number
  lookPanel: number
}

const hand = (): HandAction => ({ free: 0, x: 0, y: 0, z: 0, prop: 0, panel: 0 })

function createAction(): MascotAction {
  return {
    left: hand(),
    right: hand(),
    prop: { x: 0, y: 0.6, z: 0.4, rx: 0, ry: 0, rz: 0, scale: 0, open: 0, opacity: 1 },
    offer: 1,
    pocket: 0,
    turn: 0,
    lift: 0,
    squash: 0,
    lookPocket: 0,
    lookProp: 0,
    lookPanel: 0,
  }
}

const SPRUNG: { key: PoseKey; group: 'hands' | 'head' | 'body' }[] = [
  ...(['lhx', 'lhy', 'lhz', 'rhx', 'rhy', 'rhz'] as const).map(key => ({ key, group: 'hands' as const })),
  ...(['headX', 'headY', 'headZ'] as const).map(key => ({ key, group: 'head' as const })),
  ...(['turn', 'leanX', 'leanZ', 'shiftX', 'shiftZ'] as const).map(key => ({ key, group: 'body' as const })),
]

const SPARKS = 14

export class MascotEngine {
  readonly action = createAction()
  /** Pointer relative to the mascot's head, roughly -1..1. Y is up. */
  readonly pointer = { x: 0, y: 0, active: 0 }
  /** World-space points on the panel being held, supplied by the stage. */
  readonly panel = { active: false, near: new Vector3(), far: new Vector3(), focus: new Vector3() }
  /** How far the body is from its resting height, in world units. The held panel rides on this. */
  hover = 0
  sway = 0
  /** How loud the user is, and how loud Mimo is, 0..1. Supplied by the stage. */
  heard = 0
  spoken = 0
  /** 1 for full motion, close to 0 when reduced. */
  motion = 1

  private readonly blend = new StateBlend()
  private readonly pose = createPose()
  private readonly scratch = createPose()
  private readonly springs = new Map<PoseKey, Spring>()
  private readonly place = { x: new Spring(), y: new Spring(), scale: new Spring(1) }
  private readonly placeTarget = { x: 0, y: 0, scale: 1 }
  private readonly footLag = new Spring()
  private readonly poke = new Spring()
  private readonly gaze = { x: 0, y: 0 }

  private time = 0
  /** Fades in and out with whole sentences, where `spoken` follows syllables. */
  private talking = 0
  private blinkAt = 1.6
  private blinkClock = -1
  private placed = false

  private prop: PresentableProp | null = null
  private readonly propHolder = new Group()
  private readonly craft = createCraft()
  private readonly sparks: InstancedMesh
  private readonly sparkState = Array.from({ length: SPARKS }, () => ({ p: new Vector3(), v: new Vector3(), life: 0, size: 0 }))

  constructor(readonly rig: MascotRig, private readonly config: MascotMotionConfig) {
    for (const { key } of SPRUNG) this.springs.set(key, new Spring(NEUTRAL[key]))
    this.propHolder.visible = false
    rig.carry.add(this.propHolder, this.craft.object)
    this.sparks = new InstancedMesh(
      new SphereGeometry(0.02, 12, 10),
      new MeshStandardMaterial({ color: L.color.lavender, roughness: 0.6 }),
      SPARKS,
    )
    this.sparks.frustumCulled = false
    this.sparks.visible = false
    rig.root.add(this.sparks)
  }

  get state() {
    return this.blend.current
  }

  /** How fully the character is in a given state right now, 0..1. */
  weightOf(state: MascotState) {
    return this.blend.weights[state]
  }

  setState(state: MascotState) {
    const { enter } = this.config.states[state]
    this.blend.enter(state, this.motion < 1 ? Math.min(enter, 0.25) : enter, state === 'SUCCESS')
    // People blink when their attention shifts. It also hides the change of expression.
    if (this.blinkClock < 0) this.blinkClock = 0
    if (state === 'SUCCESS' && this.motion === 1) this.burst()
  }

  setPlace(x: number, y: number, scale: number) {
    Object.assign(this.placeTarget, { x, y, scale })
    if (this.placed) return
    this.placed = true
    this.place.x.snap(x)
    this.place.y.snap(y)
    this.place.scale.snap(scale)
  }

  /** A friendly prod: it squishes and springs back. */
  boop() {
    this.poke.velocity = -2.6 * (this.motion < 1 ? 0.3 : 1)
    this.blinkClock = 0
  }

  /** Gives it the object that stands for an artifact, or takes it away. */
  setProp(artifact: Artifact | null) {
    if (this.prop) disposeTree(this.prop.object)
    const prop = (this.prop = artifact && createProp(artifact))
    this.propOpacity = 1
    this.propHolder.visible = !!prop
    if (prop) this.propHolder.add(prop.object)
  }

  /** The middle, right edge and top edge of the prop in world space, used to hand over to the HTML panel. */
  propFrame() {
    if (!this.prop) return null
    const { center, right, top } = this.corners
    const { width, height } = this.prop.size
    this.prop.object.updateWorldMatrix(true, false)
    this.prop.object.localToWorld(center.set(0, 0, 0))
    this.prop.object.localToWorld(right.set(width / 2, 0, 0))
    this.prop.object.localToWorld(top.set(0, height / 2, 0))
    return this.corners
  }

  // These return shared vectors: read them straight away, do not keep them.
  headPosition() {
    return this.rig.head.localToWorld(this._point.set(0, L.head.centerY, 0))
  }

  pocketPosition() {
    return this.rig.torso.localToWorld(this._point.set(0, L.pocket.centerY + 0.04, 0.3))
  }

  shoulderPosition() {
    return this.rig.torso.localToWorld(this._point.copy(this.rig.arms.left.shoulder))
  }

  update(rawDelta: number) {
    const real = Math.min(rawDelta, 1 / 15)
    const dt = real * this.config.tempo
    const { motion } = this
    this.time += dt

    this.blend.update(dt, s => this.config.states[s].pace)
    this.composePose(dt)
    this.applyBody(real)
    this.applyFace(dt)
    this.applyProp()
    this.rig.root.updateMatrixWorld()
    this.applyArm(this.rig.arms.left, this.action.left)
    this.applyArm(this.rig.arms.right, this.action.right)
    this.applyLeg(this.rig.legs.left, this.pose.lfy, this.pose.lfz)
    this.applyLeg(this.rig.legs.right, this.pose.rfy, this.pose.rfz)
    this.applyCraft()
    if (motion === 1 || this.sparks.visible) this.updateSparks(dt)
  }

  // Pose -------------------------------------------------------------------

  private composePose(dt: number) {
    const { pose, scratch, blend, action } = this
    for (const key of POSE_KEYS) pose[key] = 0
    for (const state of MASCOT_STATES) {
      const weight = blend.weights[state]
      if (weight <= 0) continue
      Object.assign(scratch, NEUTRAL)
      STATE_POSES[state](scratch, state === 'IDLE' ? this.time : blend.clocks[state], this.motion < 1 ? 0.12 : 1, action.offer)
      for (const key of POSE_KEYS) pose[key] += scratch[key] * weight
    }

    // Attention is added before the springs, so the head follows with a little weight behind it.
    const { attention } = this.config
    const follow = pose.follow * this.pointer.active * (1 - clamp(action.lookPocket + action.lookProp + action.lookPanel, 0, 1))
    pose.headY += this.pointer.x * attention.headYaw * follow
    pose.headX -= this.pointer.y * attention.headPitch * follow
    let gazeX = pose.gazeX + this.pointer.x * attention.gaze * follow
    let gazeY = pose.gazeY + this.pointer.y * attention.gaze * 0.8 * follow

    const glance = (weight: number, yaw: number, pitch: number) => {
      if (weight <= 0) return
      pose.headY = lerp(pose.headY, yaw, weight)
      pose.headX = lerp(pose.headX, pitch, weight)
      gazeX = lerp(gazeX, yaw * 0.16, weight)
      gazeY = lerp(gazeY, -pitch * 0.2, weight)
    }
    glance(action.lookPocket, -0.04, 0.34)
    if (action.lookProp > 0) {
      const { x, y, z } = action.prop
      glance(action.lookProp, clamp(Math.atan2(x, z + 0.3), -0.6, 0.6), clamp((1.18 - y) * 0.42, -0.35, 0.34))
    }
    glance(action.lookPanel, 0.34, 0.06)

    this.gaze.x = damp(this.gaze.x, gazeX, 14, dt)
    this.gaze.y = damp(this.gaze.y, gazeY, 14, dt)

    this.applyVoice(dt)
    pose.turn += action.turn
    const { springs } = this.config
    for (const { key, group } of SPRUNG) {
      const { frequency, damping } = springs[group]
      pose[key] = this.springs.get(key)!.step(pose[key], frequency, this.motion < 1 ? 1 : damping, dt)
    }
  }

  /** There is no mouth, so talking shows in the rest of the body: nods on the syllables, small sways across the sentence. */
  private applyVoice(dt: number) {
    const { pose, time, motion, spoken, heard } = this
    this.talking = damp(this.talking, spoken > 0.04 ? 1 : 0, spoken > 0.04 ? 7 : 2.2, dt)
    const t = this.talking * motion
    pose.headX += (0.03 - spoken * 0.17) * t
    pose.headZ += Math.sin(time * 1.9) * 0.045 * t
    pose.headY += Math.sin(time * 1.3 + 1) * 0.05 * t
    pose.squash += (spoken * 0.05 - 0.012) * t
    const wave = Math.sin(time * 2.6) * 0.03 + spoken * 0.07
    pose.lhy += wave * t
    pose.rhy += (spoken * 0.1 - wave * 0.5) * t
    pose.lhz += spoken * 0.05 * t
    pose.rhz += spoken * 0.05 * t
    // And a small nod along with what it hears.
    pose.headX += heard * 0.09 * motion * this.blend.weights.LISTENING
  }

  // Body -------------------------------------------------------------------

  private applyBody(dt: number) {
    const { rig, pose, action, config, time } = this
    const { frequency, damping } = config.springs.place
    const x = this.place.x.step(this.placeTarget.x, frequency, this.motion < 1 ? 1 : damping, dt)
    const y = this.place.y.step(this.placeTarget.y, frequency, 1, dt)
    const scale = this.place.scale.step(this.placeTarget.scale, frequency, 1, dt)
    rig.root.position.set(x, y, 0)
    rig.root.scale.setScalar(scale)

    const travel = clamp(this.place.x.velocity, -3, 3) * this.motion
    const poke = this.poke.step(0, 2.4, 0.28, dt)
    const drift = Math.sin(time * config.float.pace) * config.float.amplitude * pose.float * this.motion
    const height = config.float.height + drift + pose.lift + action.lift
    this.hover = (drift + pose.lift + action.lift) * scale

    // Lean around the hips rather than the feet: it hovers, it does not pivot on the floor.
    const pivot = 0.5
    const leanX = pose.leanX
    const leanZ = pose.leanZ - travel * 0.04
    this.sway = leanZ
    rig.float.rotation.set(leanX, pose.turn + travel * 0.07, leanZ)
    rig.float.position.set(
      pose.shiftX + Math.sin(leanZ) * pivot,
      height + pivot * (1 - Math.cos(leanZ) * Math.cos(leanX)),
      pose.shiftZ - Math.sin(leanX) * pivot,
    )

    const breath = Math.sin(time * config.breath.pace) * config.breath.amplitude
    const squash = clamp(pose.squash + action.squash + poke * 0.55, -0.2, 0.16)
    rig.torso.scale.set(
      1 - squash * 0.55 + breath,
      1 + squash + breath * 0.35,
      1 - squash * 0.55 + breath * 1.25,
    )

    // The head moves a beat behind the breath, and tips slightly as the body travels.
    rig.head.position.y = L.head.pivotY + Math.sin(time * config.breath.pace - 0.6) * config.breath.amplitude * 0.5
    rig.head.rotation.set(pose.headX, pose.headY, pose.headZ + travel * 0.05, 'YXZ')

    this.footLag.step(-travel * 0.022 - this.poke.velocity * 0.008, 1.7, 0.3, dt)

    const spread = 1 + height * 0.9
    rig.shadow.scale.set(1.5 * spread, 0.92 * spread, 1)
    rig.shadow.position.set(rig.float.position.x * 0.6, 0.002, 0.06)
    ;(rig.shadow.material as MeshStandardMaterial).opacity = clamp(0.5 - height * 0.95, 0.1, 0.5)

    rig.pocket.morphTargetInfluences![0] = action.pocket
    rig.pocketLining.position.set(0, action.pocket * 0.004, action.pocket * 0.075)
  }

  // Face -------------------------------------------------------------------

  private applyFace(dt: number) {
    const { blink } = this.config
    this.blinkAt -= dt
    if (this.blinkAt <= 0 && this.blinkClock < 0) this.blinkClock = 0
    let lid = 1
    if (this.blinkClock >= 0) {
      this.blinkClock += dt
      const t = this.blinkClock / blink.duration
      // Shuts fast, opens a little slower.
      lid = t < 0.4 ? 1 - t / 0.4 : clamp((t - 0.4) / 0.6, 0, 1)
      if (t >= 1) {
        this.blinkClock = -1
        lid = 1
        this.blinkAt = Math.random() < blink.doubleChance ? 0.09 : lerp(blink.minGap, blink.maxGap, Math.random())
      }
    }

    const { eyeSmile, eyeOpen, worry } = this.pose
    // The two eye shapes trade places at the moment the lid is closed.
    const reveal = clamp(Math.abs(eyeSmile - 0.5) * 2, 0, 1)
    const smiling = eyeSmile > 0.5
    this.applyEye(this.rig.eyes.left, lid * reveal * eyeOpen, smiling, worry)
    this.applyEye(this.rig.eyes.right, lid * reveal * eyeOpen, smiling, worry)
  }

  private applyEye(eye: EyeRig, open: number, smiling: boolean, worry: number) {
    placeEye(eye, this.gaze.x, this.gaze.y)
    eye.oval.visible = !smiling
    eye.smile.visible = smiling
    const [w, h, d] = L.eyes.size
    const y = Math.max(0.09, open)
    eye.oval.scale.set(w * (1 + (1 - Math.min(1, y)) * 0.18), h * y * (1 - worry * 0.08), d)
    eye.oval.rotation.z = -eye.side * worry * 0.16
    eye.smile.scale.set(1, Math.max(0.1, Math.min(1, open)), 1)

    eye.brow.visible = worry > 0.04
    if (eye.brow.visible) {
      eye.brow.position.set(-eye.side * 0.008, 0.108 + worry * 0.03, 0.02)
      eye.brow.rotation.z = -eye.side * worry * 0.42
      eye.brow.scale.setScalar(clamp(worry * 1.1, 0.01, 1))
    }
  }

  // Prop, arms, legs -------------------------------------------------------

  private applyProp() {
    if (!this.prop) return
    const { prop } = this.action
    this.propHolder.position.set(prop.x, prop.y, prop.z)
    this.propHolder.rotation.set(prop.rx, prop.ry, prop.rz)
    this.propHolder.scale.setScalar(Math.max(0.001, prop.scale))
    this.propHolder.visible = prop.scale > 0.002 && prop.opacity > 0.01
    this.prop.setOpen(prop.open)
    if (this.propOpacity !== prop.opacity) {
      this.propOpacity = prop.opacity
      this.prop.object.traverse((node: Object3D) => {
        const material = (node as { material?: MeshStandardMaterial }).material
        if (!material) return
        material.transparent = true
        material.opacity = prop.opacity
      })
    }
  }

  private propOpacity = 1
  private readonly corners = { center: new Vector3(), right: new Vector3(), top: new Vector3() }
  private readonly _target = new Vector3()
  private readonly _point = new Vector3()
  private readonly _pole = new Vector3()
  private readonly _elbow = new Vector3()
  private readonly _tip = new Vector3()
  private readonly _x = new Vector3()
  private readonly _y = new Vector3()
  private readonly _z = new Vector3()
  private readonly _m = new Matrix4()

  private applyArm(arm: ArmRig, action: HandAction) {
    const { pose, rig, _target: target, _point: point } = this
    const isLeft = arm.side === 1
    const torso = rig.torso
    if (isLeft) target.set(pose.lhx, pose.lhy, pose.lhz)
    else target.set(pose.rhx, pose.rhy, pose.rhz)

    // Pointing at a problem: the arm on the panel's side straightens toward it.
    if (isLeft && pose.point > 0 && this.panel.active) {
      torso.worldToLocal(point.copy(this.panel.focus)).sub(arm.shoulder).normalize()
      point.multiplyScalar((L.arm.upper + L.arm.fore) * 1.16).add(arm.shoulder)
      target.lerp(point, pose.point)
    }
    if (action.free > 0) target.lerp(point.set(action.x, action.y, action.z), action.free)
    if (action.prop > 0 && this.prop) {
      const grip = isLeft ? this.prop.grip.left : this.prop.grip.right
      torso.worldToLocal(this.prop.object.localToWorld(point.copy(grip)))
      target.lerp(point, action.prop)
    }
    const holding = action.panel * this.blend.weights.PRESENTING
    if (holding > 0 && this.panel.active) {
      torso.worldToLocal(point.copy(isLeft ? this.panel.near : this.panel.far))
      target.lerp(point, holding)
    }

    const elbow = isLeft ? pose.lElbow : pose.rElbow
    this._pole.set(arm.side * 0.75, -0.55 * elbow, -0.45)
    solveReach(arm.shoulder, target, this._pole, L.arm.upper, L.arm.fore, this._elbow, this._tip)
    this.clearBelly(this._elbow, arm.side)
    arm.limb.update(arm.shoulder, this._elbow, this._tip)

    // Fingers continue the forearm; the thumb rolls from forward to up.
    const grip = Math.max(isLeft ? pose.lPalm : pose.rPalm, action.prop, holding)
    this._y.copy(arm.limb.tipDirection).negate()
    // At rest it turns a little toward the body, the way a relaxed hand does.
    this._z.set(-arm.side * 0.85 * (1 - grip), 0.25 + grip * 0.9, 1 - grip * 0.55)
    this._z.addScaledVector(this._y, -this._z.dot(this._y)).normalize()
    this._x.crossVectors(this._y, this._z)
    arm.hand.quaternion.setFromRotationMatrix(this._m.makeBasis(this._x, this._y, this._z))
    arm.hand.position.copy(this._tip)
  }

  /** Keeps an elbow outside the body, so an arm that crosses over goes around the belly and not through it. */
  private clearBelly(elbow: Vector3, side: number) {
    const depth = L.body.depth
    const clearance = bodyRadius(elbow.y) + L.arm.radius[0] * 0.72
    const reach = Math.hypot(elbow.x, elbow.z / depth)
    if (reach >= clearance) return
    // Too close to the axis to have a direction of its own: go out to the arm's side.
    const x = reach < 0.05 ? side : elbow.x / reach
    const z = reach < 0.05 ? 0 : elbow.z / depth / reach
    elbow.x = x * clearance
    elbow.z = z * clearance * depth
  }

  private applyLeg(leg: LegRig, liftY: number, swingZ: number) {
    const [fx, fy, fz] = L.leg.foot
    const lag = this.footLag.value
    this._tip.set(fx * leg.side + lag * 1.4, fy + liftY, fz + swingZ)
    this._elbow.copy(leg.hip).add(this._tip).multiplyScalar(0.5)
    this._elbow.z += 0.03
    leg.limb.update(leg.hip, this._elbow, this._tip)
    leg.foot.position.copy(this._tip)
    // Toes hang while it floats and swing with the leg.
    leg.foot.rotation.set(0.24 - swingZ * 3.2, leg.side * 0.2, lag * 1.6)
  }

  // Extras -----------------------------------------------------------------

  private applyCraft() {
    const weight = this.pose.craft
    const { object, pieces } = this.craft
    object.visible = weight > 0.01
    if (!object.visible) return
    const t = this.time
    const m = this.motion
    object.position.set(0, 0.79 + 0.015 * Math.sin(t * 2.1) * m, 0.56)
    object.scale.setScalar(weight)
    pieces.forEach((piece, i) => {
      // They circle, and every few seconds gather as if clicking together.
      const angle = t * 1.7 * m + (i / pieces.length) * Math.PI * 2
      const gather = 0.5 + 0.5 * Math.sin(t * 1.15 * m)
      const radius = lerp(0.075, 0.155, gather)
      piece.position.set(Math.cos(angle) * radius, Math.sin(angle * 1.0) * radius * 0.55 + 0.03, Math.sin(angle) * radius * 0.7)
      piece.rotation.set(t * 0.9 * m + i, t * 1.2 * m + i * 2, 0)
    })
  }

  private burst() {
    this.sparks.visible = true
    this.sparkState.forEach((spark, i) => {
      const angle = (i / SPARKS) * Math.PI * 2 + Math.random() * 0.4
      const speed = 0.75 + Math.random() * 0.55
      spark.p.set(Math.cos(angle) * 0.42, 1.25 + Math.sin(angle) * 0.35, 0.05)
      spark.v.set(Math.cos(angle) * speed, Math.sin(angle) * speed * 0.8 + 1.0, 0.2 + Math.random() * 0.4)
      spark.life = -0.22 - Math.random() * 0.12
      spark.size = 0.55 + Math.random() * 0.95
    })
  }

  private updateSparks(dt: number) {
    if (!this.sparks.visible) return
    let alive = false
    this.sparkState.forEach((spark, i) => {
      spark.life += dt
      const t = spark.life / 1.25
      let size = 0
      if (t > 0 && t < 1) {
        spark.v.y -= 2.5 * dt
        spark.v.multiplyScalar(1 - 1.1 * dt)
        spark.p.addScaledVector(spark.v, dt)
        size = spark.size * Math.min(1, t * 8) * (1 - t * t)
      }
      if (t < 1) alive = true
      this.sparks.setMatrixAt(i, this._m.makeScale(size, size, size).setPosition(spark.p))
    })
    this.sparks.instanceMatrix.needsUpdate = true
    this.sparks.visible = alive
  }

  dispose() {
    this.setProp(null)
    this.sparks.dispose()
    // The craft, sparks and body all hang off the rig, which frees them together.
    this.rig.dispose()
  }
}

export type { Pose }
