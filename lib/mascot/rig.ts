import {
  CanvasTexture,
  CapsuleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { MASCOT_LOOK } from '~/config/mascot-look'
import {
  createBodyGeometry,
  createFaceGeometry,
  createHoodGeometry,
  createPocketGeometry,
  faceAnchor,
  pocketOpening,
} from './geometry'
import { SoftLimb } from './SoftLimb'

export interface EyeRig {
  group: Group
  oval: Mesh
  /** The curved, smiling eye. Swapped in while the lid is shut. */
  smile: Mesh
  brow: Mesh
  side: 1 | -1
}

export interface ArmRig {
  limb: SoftLimb
  hand: Group
  shoulder: Vector3
  side: 1 | -1
}

export interface LegRig {
  limb: SoftLimb
  foot: Group
  hip: Vector3
  side: 1 | -1
}

/**
 * root  - where the character stands, and its size
 *  shadow
 *  float - hover, turn, lean
 *   torso - body, pocket, arms; squashes and stretches
 *    head  - hood, face, eyes
 *   legs
 *   carry - whatever it is holding
 */
export interface MascotRig {
  root: Group
  float: Group
  torso: Group
  head: Group
  carry: Group
  shadow: Mesh
  pocket: Mesh
  pocketLining: Mesh
  eyes: { left: EyeRig; right: EyeRig }
  arms: { left: ArmRig; right: ArmRig }
  legs: { left: LegRig; right: LegRig }
  dispose: () => void
}

const L = MASCOT_LOOK

function matte(color: string, sheen = 0.5) {
  return new MeshPhysicalMaterial({
    color,
    roughness: 0.88,
    metalness: 0,
    sheen,
    sheenRoughness: 0.65,
    sheenColor: new Color(L.color.lavenderSoft),
    envMapIntensity: 0.9,
  })
}

function createShadowTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  // Gaussian-ish falloff; a plain two-stop gradient shows a visible edge.
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    gradient.addColorStop(t, `rgba(255,255,255,${Math.exp(-t * t * 5.2) * (1 - t ** 6)})`)
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function createMascotRig(): MascotRig {
  const root = new Group()
  const float = new Group()
  const torso = new Group()
  const head = new Group()
  const carry = new Group()
  root.name = 'mascot'
  float.name = 'float'
  torso.name = 'torso'
  head.name = 'head'
  carry.name = 'carry'

  const hoodMaterial = matte(L.color.hood, 0.45)
  const faceMaterial = matte(L.color.face, 0.15)
  const bodyMaterial = matte(L.color.body, 0.5)
  const pocketMaterial = matte(L.color.pocket, 0.4)
  const liningMaterial = new MeshStandardMaterial({ color: L.color.lining, roughness: 0.95 })
  const eyeMaterial = new MeshPhysicalMaterial({
    color: L.color.eye,
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.7,
  })
  const glintMaterial = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })

  const solid = (mesh: Mesh) => {
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  // Head -------------------------------------------------------------------
  const skull = new Group()
  skull.position.y = L.head.centerY
  skull.rotation.x = L.head.pitch
  const hood = solid(new Mesh(createHoodGeometry(), hoodMaterial))
  hood.name = 'hood'
  const face = new Mesh(createFaceGeometry(), faceMaterial)
  face.name = 'face'
  face.receiveShadow = true
  skull.add(hood, face)
  head.add(skull)
  head.position.y = L.head.pivotY

  const ovalGeometry = new SphereGeometry(1, 32, 24)
  const glintGeometry = new SphereGeometry(1, 12, 10)
  const smileGeometry = new TorusGeometry(0.058, 0.0165, 12, 28, Math.PI * 0.86)
  smileGeometry.rotateZ(Math.PI * 0.07)
  smileGeometry.translate(0, -0.026, 0)
  const browGeometry = new CapsuleGeometry(0.0105, 0.066, 6, 12)
  browGeometry.rotateZ(Math.PI / 2)

  const createEye = (side: 1 | -1): EyeRig => {
    const group = new Group()
    const oval = new Mesh(ovalGeometry, eyeMaterial)
    oval.scale.set(...L.eyes.size)
    const glint = new Mesh(glintGeometry, glintMaterial)
    glint.position.set(-0.3, 0.42, 0.84)
    glint.scale.set(0.21, 0.145, 0.12)
    oval.add(glint)
    const smile = new Mesh(smileGeometry, eyeMaterial)
    smile.position.z = 0.012
    smile.visible = false
    for (const angle of [Math.PI * 0.07, Math.PI * 0.93]) {
      const cap = new Mesh(glintGeometry, eyeMaterial)
      cap.scale.setScalar(0.0165)
      cap.position.set(Math.cos(angle) * 0.058, Math.sin(angle) * 0.058 - 0.026, 0)
      smile.add(cap)
    }
    const brow = new Mesh(browGeometry, eyeMaterial)
    brow.visible = false
    group.add(oval, smile, brow)
    skull.add(group)
    const eye: EyeRig = { group, oval, smile, brow, side }
    placeEye(eye, 0, 0)
    return eye
  }

  // Body -------------------------------------------------------------------
  const body = solid(new Mesh(createBodyGeometry(), bodyMaterial))
  body.name = 'body'
  const pocket = solid(new Mesh(createPocketGeometry(), pocketMaterial))
  pocket.name = 'pocket'
  pocket.morphTargetInfluences = [0]
  const pocketLining = new Mesh(
    new TubeGeometry(pocketOpening(L.pocket.thickness * 0.3), 24, 0.0085, 8, false),
    liningMaterial,
  )
  // Rounded ends, so the lining reads as piping rather than a cut tube.
  const opening = pocketOpening(L.pocket.thickness * 0.3)
  for (const end of [0, 1]) {
    const cap = new Mesh(new SphereGeometry(0.0085, 12, 10), liningMaterial)
    opening.getPoint(end, cap.position)
    pocketLining.add(cap)
  }
  torso.add(body, pocket, pocketLining, head)

  // Arms and legs ----------------------------------------------------------
  const palmGeometry = new SphereGeometry(1, 28, 20)

  const createArm = (side: 1 | -1): ArmRig => {
    const limb = new SoftLimb(bodyMaterial, L.arm.radius[0], L.arm.radius[1])
    const hand = new Group()
    hand.name = side === 1 ? 'hand-left' : 'hand-right'
    const palm = solid(new Mesh(palmGeometry, bodyMaterial))
    palm.scale.set(...L.hand.size)
    palm.position.y = -0.035
    const thumb = solid(new Mesh(palmGeometry, bodyMaterial))
    thumb.scale.set(0.031, 0.05, 0.034)
    thumb.position.set(0, -0.026, 0.056)
    thumb.rotation.x = -0.55
    hand.add(palm, thumb)
    torso.add(limb.mesh, hand)
    const [x, y, z] = L.arm.shoulder
    return { limb, hand, shoulder: new Vector3(x * side, y, z), side }
  }

  const createLeg = (side: 1 | -1): LegRig => {
    const limb = new SoftLimb(bodyMaterial, L.leg.radius[0], L.leg.radius[1])
    const foot = new Group()
    foot.name = side === 1 ? 'foot-left' : 'foot-right'
    const sole = solid(new Mesh(palmGeometry, bodyMaterial))
    sole.scale.set(0.106, 0.084, 0.134)
    sole.position.set(0, -0.006, 0.03)
    foot.add(sole)
    float.add(limb.mesh, foot)
    const [x, y, z] = L.leg.hip
    return { limb, foot, hip: new Vector3(x * side, y, z), side }
  }

  // Ground shadow ----------------------------------------------------------
  const shadow = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: createShadowTexture(),
      color: L.color.shadow,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.renderOrder = -1

  float.add(torso, carry)
  root.add(shadow, float)

  return {
    root,
    float,
    torso,
    head,
    carry,
    shadow,
    pocket,
    pocketLining,
    eyes: { left: createEye(1), right: createEye(-1) },
    arms: { left: createArm(1), right: createArm(-1) },
    legs: { left: createLeg(1), right: createLeg(-1) },
    dispose: () => disposeTree(root),
  }
}

const _normal = new Vector3()
const _forward = new Vector3(0, 0, 1)

/** Slides an eye across the curved face. Gaze is an offset in face space. */
export function placeEye(eye: EyeRig, gazeX: number, gazeY: number) {
  faceAnchor(eye.side * L.eyes.spread + gazeX, L.eyes.drop + gazeY, eye.group.position, _normal)
  eye.group.quaternion.setFromUnitVectors(_forward, _normal)
}

/** Frees every geometry, material and texture below `object`. */
export function disposeTree(object: Object3D) {
  const seen = new Set<{ dispose: () => void }>()
  object.traverse((node) => {
    if (!(node instanceof Mesh)) return
    seen.add(node.geometry)
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      seen.add(material)
      const map = (material as MeshBasicMaterial).map
      if (map) seen.add(map)
    }
  })
  for (const resource of seen) resource.dispose()
  object.removeFromParent()
}
