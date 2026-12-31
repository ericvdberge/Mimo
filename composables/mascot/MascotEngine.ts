import { Group, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, Vector3 } from 'three'
import type { Artifact, ArtifactType } from '#shared/artifact'
import type { MascotMotionConfig, MascotState } from '#shared/mascot'
import { MASCOT_STATES } from '#shared/mascot'
import { solveReach } from './ik'
import { DRAWER_FOR, type DrawerName, DRAWERS, MASCOT_LOOK } from './look'
import { createPose, NEUTRAL, POSE_KEYS, type Pose, type PoseKey, STATE_POSES } from './poses'
import { createCraft, createProp, type PresentableProp } from './props'
import { type ArmRig, disposeTree, type EyeRig, type MascotRig } from './rig'
import { Spring } from './spring'
import { StateBlend } from './StateBlend'

const { clamp, damp, lerp } = MathUtils
const L = MASCOT_LOOK

/** Overrides for one hand. Each weight pulls the hand from the pose toward its target, in this order. */
export interface HandAction {
  /** Toward (x, y, z), measured from the floor. */
  free: number
  x: number
  y: number
  z: number
  /** Toward the handle of the drawer in `MascotAction.drawer`, wherever that drawer is. */
  handle: number
  /** Toward its grip on the prop. */
  prop: number
  /** Toward the edge of the HTML panel. */
  panel: number
  /** How far the fingers close while `free` is in charge. */
  grip: number
  /** 1 brings the elbow up, to reach down into something. */
  over: number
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
  /** The drawer in use, and how far each one is open. */
  drawer: DrawerName
  drawers: Record<DrawerName, number>
  turn: number
  lean: number
  lift: number
  squash: number
  lookDrawer: number
  lookProp: number
  lookPanel: number
}

const hand = (): HandAction => ({ free: 0, x: 0, y: 0, z: 0, handle: 0, prop: 0, panel: 0, grip: 0, over: 0 })

function createAction(): MascotAction {
  return {
    left: hand(),
    right: hand(),
    prop: { x: 0, y: 1, z: 0.5, rx: 0, ry: 0, rz: 0, scale: 0, open: 0, opacity: 1 },
    offer: 1,
    drawer: 'top',
    drawers: { top: 0, middle: 0, bottom: 0 },
    turn: 0,
    lean: 0,
    lift: 0,
    squash: 0,
    lookDrawer: 0,
    lookProp: 0,
    lookPanel: 0,
  }
}

const SPRUNG: { key: PoseKey; group: 'hands' | 'head' | 'body' }[] = [
  ...(['lhx', 'lhy', 'lhz', 'rhx', 'rhy', 'rhz'] as const).map(key => ({ key, group: 'hands' as const })),
  ...(['headX', 'headY', 'headZ', 'neckX', 'neckY', 'neckZ', 'brow'] as const).map(key => ({ key, group: 'head' as const })),
  ...(['turn', 'leanX', 'leanZ', 'shiftX', 'shiftZ'] as const).map(key => ({ key, group: 'body' as const })),
]

const SPARKS = 14
const UP = new Vector3(0, 1, 0)
/** From the wrist to the middle of the grip is part of what reaches. */
const FORE = L.arm.fore + L.hand.reach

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
  /** Turns toward where it is driving. */
  private readonly steer = new Spring()
  private readonly suspension = new Spring()
  private readonly poke = new Spring()
  private readonly pencil = new Spring()
  private readonly gaze = { x: 0, y: 0 }
  private readonly open = { top: 0, middle: 0, bottom: 0 }

  private time = 0
  private roll = 0
  private lastZ = 0
  /** Seconds into a pirouette, or -1. */
  private spin = -1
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
    // Attention shifts with a blink. It also hides the change of expression.
    if (this.blinkClock < 0) this.blinkClock = 0
    if (state === 'SUCCESS' && this.motion === 1) {
      this.burst()
      this.spin = 0
    }
  }

  setPlace(x: number, y: number, scale: number) {
    Object.assign(this.placeTarget, { x, y, scale })
    if (this.placed) return
    this.placed = true
    this.place.x.snap(x)
    this.place.y.snap(y)
    this.place.scale.snap(scale)
  }

  /** Another Mimo takes over the stage: it comes riding in from the side. */
  arrive(coat: { paint: string; front: string }) {
    this.rig.repaint(coat)
    if (this.motion === 1 && this.placed) this.place.x.snap(this.placeTarget.x - 3.6)
  }

  /** A friendly prod: it sinks on its springs and everything rattles. */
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
    return this.rig.head.localToWorld(this._point.set(0.02, 0, 0))
  }

  /** The inside of the drawer where something like this is kept, as if it were open. */
  drawerPosition(type: ArtifactType) {
    return this.rig.cabinet.localToWorld(this._point.set(0, L.drawer.y[DRAWER_FOR[type]] + 0.02, L.drawer.front + L.drawer.travel * 0.55))
  }

  shoulderPosition() {
    return this.rig.cabinet.localToWorld(this._point.copy(this.rig.arms.left.shoulder))
  }

  update(rawDelta: number) {
    const real = Math.min(rawDelta, 1 / 15)
    const dt = real * this.config.tempo
    this.time += dt

    this.blend.update(dt, s => this.config.states[s].pace)
    this.composePose(dt)
    this.applyBody(real, dt)
    this.applyDrawers(dt)
    this.applyHead(dt)
    this.applyEyes(dt)
    this.applyProp()
    this.rig.root.updateMatrixWorld()
    this.applyArm(this.rig.arms.left, this.action.left)
    this.applyArm(this.rig.arms.right, this.action.right)
    this.applyCraft()
    if (this.motion === 1 || this.sparks.visible) this.updateSparks(dt)
  }

  // Pose -------------------------------------------------------------------

  private composePose(dt: number) {
    const { pose, scratch, blend, action } = this
    for (const key of POSE_KEYS) pose[key] = 0
    for (const state of MASCOT_STATES) {
      const weight = blend.weights[state]
      if (weight <= 0) continue
      Object.assign(scratch, NEUTRAL)
      STATE_POSES[state](scratch, blend.clocks[state], this.motion < 1 ? 0.12 : 1, action.offer)
      for (const key of POSE_KEYS) pose[key] += scratch[key] * weight
    }

    // Attention is added before the springs, so the head follows with a little weight behind it.
    const { attention } = this.config
    const follow = pose.follow * this.pointer.active * (1 - clamp(action.lookDrawer + action.lookProp + action.lookPanel, 0, 1))
    pose.headY += this.pointer.x * attention.headYaw * follow
    pose.headX -= this.pointer.y * attention.headPitch * follow
    let gazeX = pose.gazeX + this.pointer.x * attention.gaze * follow
    let gazeY = pose.gazeY + this.pointer.y * attention.gaze * 0.8 * follow

    const glance = (weight: number, yaw: number, pitch: number, reach = 0) => {
      if (weight <= 0) return
      pose.headY = lerp(pose.headY, yaw, weight)
      pose.headX = lerp(pose.headX, pitch, weight)
      pose.neckZ = lerp(pose.neckZ, reach, weight)
      pose.neckY = lerp(pose.neckY, reach * -0.1, weight)
      gazeX = lerp(gazeX, yaw * 0.4, weight)
      gazeY = lerp(gazeY, -pitch * 0.42, weight)
    }
    // It cranes its neck to see into the drawer; further for a lower one.
    const depth = L.head.rest[1] - L.drawer.y[action.drawer]
    glance(action.lookDrawer, -0.02, 0.4 + depth * 0.3, 0.16 + depth * 0.06)
    if (action.lookProp > 0) {
      const { x, y, z } = action.prop
      glance(action.lookProp, clamp(Math.atan2(x, z + 0.2), -0.6, 0.6), clamp((1.78 - y) * 0.7, -0.4, 0.55), 0.04)
    }
    glance(action.lookPanel, 0.42, 0.12)

    this.gaze.x = damp(this.gaze.x, clamp(gazeX, -0.24, 0.24), 14, dt)
    this.gaze.y = damp(this.gaze.y, clamp(gazeY, -0.24, 0.24), 14, dt)

    this.applyVoice(dt)
    pose.turn += action.turn
    pose.leanX += action.lean
    const { springs } = this.config
    for (const { key, group } of SPRUNG) {
      const { frequency, damping } = springs[group]
      pose[key] = this.springs.get(key)!.step(pose[key], frequency, this.motion < 1 ? 1 : damping, dt)
    }
  }

  /** It has no mouth, but it does have drawers: the top one talks along, and the irises pulse. */
  private applyVoice(dt: number) {
    const { pose, time, motion, spoken, heard } = this
    this.talking = damp(this.talking, spoken > 0.04 ? 1 : 0, spoken > 0.04 ? 7 : 2.2, dt)
    const t = this.talking * motion
    pose.top += spoken * 0.34 * t
    pose.iris += spoken * 0.32 * t
    pose.headX += (0.03 - spoken * 0.16) * t
    pose.headZ += Math.sin(time * 1.9) * 0.06 * t
    pose.headY += Math.sin(time * 1.3 + 1) * 0.06 * t
    pose.neckY += spoken * 0.03 * t
    pose.brow += (spoken * 0.9 - 0.15) * t
    const wave = Math.sin(time * 2.6) * 0.03 + spoken * 0.07
    pose.lhy += wave * t
    pose.rhy += (spoken * 0.1 - wave * 0.5) * t
    pose.lGrip -= spoken * 0.5 * t
    pose.rGrip -= spoken * 0.5 * t
    // It listens with its irises, and nods along.
    const attentive = this.blend.weights.LISTENING
    pose.headX += heard * 0.1 * motion * attentive
    pose.iris += heard * 0.35 * attentive
  }

  // Body -------------------------------------------------------------------

  private applyBody(dt: number, tempo: number) {
    const { rig, pose, action, config, time, motion } = this
    const { frequency, damping } = config.springs.place
    const x = this.place.x.step(this.placeTarget.x, frequency, motion < 1 ? 1 : damping, dt)
    const y = this.place.y.step(this.placeTarget.y, frequency, 1, dt)
    const scale = this.place.scale.step(this.placeTarget.scale, frequency, 1, dt)
    rig.root.position.set(x, y, 0)
    rig.root.scale.setScalar(scale)

    // One wheel only rolls forward, so it turns toward where it is going, drives there, and turns back.
    const speed = this.place.x.velocity
    const heading = this.steer.step(clamp(speed * 0.8, -1.15, 1.15) * motion, 2.4, 0.9, dt)

    // It never stands quite still: it rolls back and forth under itself to stay upright.
    const { amplitude, pace } = config.balance
    const waver = pose.balance * motion
    const rock = Math.sin(time * pace) * 0.65 + Math.sin(time * pace * 1.73 + 1) * 0.35
    const tip = Math.sin(time * pace * 0.81 + 2) * 0.7 + Math.sin(time * pace * 1.37) * 0.3
    const z = pose.shiftZ + rock * amplitude * waver
    const leanX = pose.leanX - rock * amplitude * 0.55 * waver + clamp(Math.abs(speed) * 0.1, 0, 0.2) * motion
    const leanZ = pose.leanZ + tip * amplitude * 0.3 * waver - clamp(speed * 0.02, -0.05, 0.05) * motion

    let turn = pose.turn + heading
    if (this.spin >= 0) {
      this.spin += tempo
      const t = clamp((this.spin - 0.16) / 0.72, 0, 1)
      turn += t * t * (3 - 2 * t) * Math.PI * 2
      if (t >= 1) this.spin = -1
    }

    const lift = Math.max(0, pose.lift + action.lift)
    const R = L.wheel.radius
    rig.frame.rotation.set(leanX, turn, leanZ, 'YXZ')
    // Leans from the point where the wheel touches the floor.
    rig.frame.position.set(pose.shiftX - Math.sin(leanZ) * R * Math.cos(turn), lift + R * Math.cos(leanZ), z)

    this.roll += (speed * Math.sin(heading) * dt) / (R * scale) + (z - this.lastZ) / R
    this.lastZ = z
    rig.wheel.rotation.x = this.roll

    // The cabinet rides on springs. A hop, a slammed drawer or a prod sends it bouncing.
    const push = clamp(pose.squash + action.squash, -0.2, 0.16) * 0.42
    const poke = this.poke.step(0, 2.4, 0.28, dt)
    const bounce = this.suspension.step(push, 3.4, 0.34, dt) + poke * 0.2
    const breath = Math.sin(time * config.breath.pace) * config.breath.amplitude * motion
    const sink = clamp(bounce + breath, -0.09, 0.07)
    rig.cabinet.position.y = sink - R
    this.hover = (sink + lift) * scale
    this.sway = leanZ

    const spread = 1 + lift * 1.6
    rig.shadow.scale.set(1.02 * spread, 0.56 * spread, 1)
    rig.shadow.position.set(rig.frame.position.x * 0.6 + 0.03, 0.002, z)
    ;(rig.shadow.material as MeshStandardMaterial).opacity = clamp(0.62 - lift * 1.3, 0.12, 0.62)
  }

  private applyDrawers(dt: number) {
    const rattle = Math.abs(this.poke.velocity) * 0.02
    DRAWERS.forEach((name, i) => {
      const wanted = this.pose[name] + this.action.drawers[name] + rattle * (1 - i * 0.25)
      // Quick, but never instant, so a performance that is cut short still shuts its drawers.
      this.open[name] = damp(this.open[name], clamp(wanted, 0, 1.08), 26, dt)
      this.rig.drawers[name].position.z = L.drawer.front + this.open[name] * L.drawer.travel
    })
  }

  // Head -------------------------------------------------------------------

  private applyHead(dt: number) {
    const { rig, pose } = this
    const [x, y, z] = L.head.rest
    rig.head.position.set(x + pose.neckX, y + pose.neckY + this.suspension.velocity * -0.012, z + pose.neckZ)
    // The head stays with you while the body steers away.
    rig.head.rotation.set(pose.headX, pose.headY - this.steer.value * 0.7, pose.headZ - 0.06, 'YXZ')

    this._point.set(...L.neck.base)
    this._target.set(...L.head.socket).applyQuaternion(rig.head.quaternion).add(rig.head.position)
    this._y.set(0, 1, 0).applyQuaternion(rig.head.quaternion).lerp(UP, 0.35).normalize()
    rig.neck.update(this._point, UP, this._target, this._y)

    const nudge = this.springs.get('headZ')!.velocity * 0.12 + this.poke.velocity * 0.12
    const fiddle = pose.pencil * Math.sin(this.time * 6) * 0.09 * this.motion
    const swing = this.pencil.step(clamp(nudge, -0.5, 0.5), 3.2, 0.16, dt)
    rig.pencil.rotation.set(0.35 + swing * 0.5, 0, -0.42 + swing + fiddle)
  }

  private applyEyes(dt: number) {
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
    for (const eye of this.rig.eyes) this.applyEye(eye, lid)
  }

  private applyEye(eye: EyeRig, lid: number) {
    const { eyeSmile, eyeOpen, worry, brow, iris, flicker } = this.pose
    const { radius: r, depth, side } = eye
    const { x, y } = this.gaze
    eye.iris.position.set(x * r, y * r, depth * 0.24 + r * (0.312 - (x * x + y * y) * 0.4))
    eye.iris.rotation.set(-y * 0.75, x * 0.75, 0)
    const blinkOut = flicker * (0.5 + 0.5 * Math.sin(this.time * 3.4 + (side > 0 ? Math.PI : 0)))
    eye.iris.scale.set(1 + iris - blinkOut * 0.22, 1 + iris - blinkOut * 0.22, 1)
    ;(eye.iris.material as MeshStandardMaterial).emissiveIntensity = 0.25 + this.spoken * this.talking * 0.9 + blinkOut * 0.5 + this.heard * 0.4 * this.blend.weights.LISTENING

    // Where the edge of each shutter stands, in radians above the middle of the lens. They meet just below it.
    const upper = lerp(-0.12, lerp(0.1, 1.12, eyeOpen) - worry * 0.42, lid)
    const lower = lerp(-0.12, lerp(-1.4, 0.12, eyeSmile), lid)
    eye.upperLid.rotation.set(-upper, 0, -side * worry * 0.34)
    eye.lowerLid.rotation.x = -lower

    // Raised, or with the inner ends up.
    eye.visor.rotation.set(-brow * 0.17, 0, eye.tilt - side * worry * 0.42 - side * brow * 0.05)
    eye.visor.position.set(0, brow * r * 0.12, 0)
  }

  // Prop and arms ----------------------------------------------------------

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
  private readonly _wrist = new Vector3()
  private readonly _y = new Vector3()
  private readonly _q = new Quaternion()
  private readonly _m = new Matrix4()

  private applyArm(arm: ArmRig, action: HandAction) {
    const { pose, rig, _target: target, _point: point } = this
    const isLeft = arm.side === 1
    const { cabinet } = rig
    if (isLeft) target.set(pose.lhx, pose.lhy, pose.lhz)
    else target.set(pose.rhx, pose.rhy, pose.rhz)

    // Pointing at a problem: the arm on the panel's side straightens toward it.
    if (isLeft && pose.point > 0 && this.panel.active) {
      cabinet.worldToLocal(point.copy(this.panel.focus)).sub(arm.shoulder).normalize()
      point.multiplyScalar(L.arm.upper + FORE).add(arm.shoulder)
      target.lerp(point, pose.point)
    }
    // Fiddling with the pencil behind its ear, wherever the head is.
    if (isLeft && pose.pencil > 0) {
      cabinet.worldToLocal(rig.pencil.localToWorld(point.set(0, 0.17, 0.02)))
      target.lerp(point, pose.pencil)
    }
    if (action.free > 0) target.lerp(point.set(action.x, action.y, action.z), action.free)
    if (action.handle > 0) {
      const [x, y, z] = L.drawer.handle
      target.lerp(point.set(x, y, z).add(rig.drawers[this.action.drawer].position), action.handle)
    }
    if (action.prop > 0 && this.prop) {
      const grip = isLeft ? this.prop.grip.left : this.prop.grip.right
      cabinet.worldToLocal(this.prop.object.localToWorld(point.copy(grip)))
      target.lerp(point, action.prop)
    }
    const holding = action.panel * this.blend.weights.PRESENTING
    if (holding > 0 && this.panel.active) {
      cabinet.worldToLocal(point.copy(isLeft ? this.panel.near : this.panel.far))
      target.lerp(point, holding)
    }

    this._pole.set(arm.side, lerp(-0.5, 1.5, action.over), lerp(-0.05, 0.25, action.over))
    solveReach(arm.shoulder, target, this._pole, L.arm.upper, FORE, this._elbow, this._tip)
    this.clearCabinet(this._elbow, arm.side)

    // The hand continues the forearm.
    const along = this._y.copy(this._tip).sub(this._elbow).normalize()
    this._q.setFromUnitVectors(UP, along)
    const wrist = this._wrist.copy(this._tip).addScaledVector(along, -L.hand.reach)
    arm.hand.position.copy(wrist)
    arm.hand.quaternion.copy(this._q)
    arm.fore.position.copy(this._elbow)
    arm.fore.quaternion.copy(this._q)
    arm.fore.scale.y = this._elbow.distanceTo(wrist)
    arm.elbow.position.copy(this._elbow)
    arm.upper.position.copy(arm.shoulder)
    arm.upper.quaternion.setFromUnitVectors(UP, point.copy(this._elbow).sub(arm.shoulder).normalize())
    arm.upper.scale.y = this._elbow.distanceTo(arm.shoulder)

    let grip = lerp(isLeft ? pose.lGrip : pose.rGrip, action.grip, action.free)
    grip = lerp(grip, 0.92, Math.max(action.handle, action.prop, holding))
    for (const finger of arm.fingers) finger.rotation.z = lerp(-0.42, 0.17, clamp(grip, -0.2, 1))
  }

  /** Keeps an elbow out of the cabinet, so an arm goes around the corner and not through it. */
  private clearCabinet(elbow: Vector3, side: number) {
    const wide = L.cabinet.size[0] / 2 + 0.08
    const deep = L.cabinet.size[2] / 2 + 0.08
    if (elbow.z < deep && elbow.x * side < wide) elbow.x = side * wide
  }

  // Extras -----------------------------------------------------------------

  private applyCraft() {
    const weight = this.pose.craft
    const { object, pieces } = this.craft
    object.visible = weight > 0.01
    if (!object.visible) return
    const t = this.time
    const m = this.motion
    // Above the open drawer.
    object.position.set(0, 1.47 + 0.015 * Math.sin(t * 2.1) * m, 0.6)
    object.scale.setScalar(weight)
    pieces.forEach((piece, i) => {
      // They circle, and every few seconds gather as if clicking together.
      const angle = t * 1.7 * m + (i / pieces.length) * Math.PI * 2
      const gather = 0.5 + 0.5 * Math.sin(t * 1.15 * m)
      const radius = lerp(0.075, 0.15, gather)
      piece.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.5 + 0.03, Math.sin(angle) * radius * 0.7)
      piece.rotation.set(t * 0.9 * m + i, t * 1.2 * m + i * 2, 0)
    })
  }

  private burst() {
    this.sparks.visible = true
    this.sparkState.forEach((spark, i) => {
      const angle = (i / SPARKS) * Math.PI * 2 + Math.random() * 0.4
      const speed = 0.75 + Math.random() * 0.55
      spark.p.set(Math.cos(angle) * 0.4, 1.45 + Math.sin(angle) * 0.3, 0.1)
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
