import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { FlexTube } from './FlexTube'
import { type DrawerName, DRAWERS, MASCOT_LOOK } from './look'
import { Assembly, ball, box, hose, ring, rod, turned, wornEnamel } from './parts'

export interface EyeRig {
  /** The glowing ring. It slides over the glass to look around, and widens. */
  iris: Mesh
  /** Two shutters. Rotating one about x opens or closes it. */
  upperLid: Mesh
  lowerLid: Mesh
  /** The hood over the lens, which does the work of an eyebrow. */
  visor: Group
  radius: number
  depth: number
  /** How the visor sits at rest. */
  tilt: number
  side: 1 | -1
}

export interface ArmRig {
  /** Pairs of rods. Their length is their y scale. */
  upper: Group
  fore: Group
  elbow: Object3D
  hand: Group
  fingers: Group[]
  shoulder: Vector3
  side: 1 | -1
}

/**
 * root  - where the character stands, and its size
 *  shadow
 *  frame - turns and leans around the axle
 *   wheel
 *   cabinet - rides on the suspension; everything below is measured from the floor
 *    drawers
 *    neck, head - lenses, shutters, pencil
 *    arms
 *    carry - whatever it is holding
 */
export interface MascotRig {
  root: Group
  frame: Group
  wheel: Group
  cabinet: Group
  drawers: Record<DrawerName, Group>
  neck: FlexTube
  head: Group
  pencil: Group
  carry: Group
  shadow: Mesh
  eyes: EyeRig[]
  arms: { left: ArmRig; right: ArmRig }
  /** Paints the drawers and the hood in other colours. */
  repaint: (coat: { paint: string; front: string }) => void
  dispose: () => void
}

const L = MASCOT_LOOK
const HALF_TURN = Math.PI / 2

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

/** What is in the drawer, drawn by hand on its label. */
function createLabel(name: DrawerName) {
  const canvas = document.createElement('canvas')
  canvas.width = 264
  canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fbf6ec'
  ctx.fillRect(0, 0, 264, 96)
  ctx.strokeStyle = ctx.fillStyle = '#5b5364'
  ctx.lineWidth = 7
  ctx.lineCap = ctx.lineJoin = 'round'
  const line = (...points: number[]) => {
    ctx.beginPath()
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!)
    ctx.stroke()
  }
  if (name === 'top') {
    // A picture and a film.
    ctx.strokeRect(46, 24, 68, 48)
    line(54, 64, 74, 44, 88, 58, 96, 50, 107, 64)
    ctx.strokeRect(150, 24, 68, 48)
    ctx.beginPath()
    ctx.moveTo(176, 36); ctx.lineTo(196, 48); ctx.lineTo(176, 60)
    ctx.fill()
  } else if (name === 'middle') {
    // Plus, minus, and a tick.
    line(50, 48, 82, 48); line(66, 32, 66, 64); line(108, 48, 138, 48); line(170, 50, 184, 64, 212, 32)
  } else {
    // A window and a list.
    ctx.strokeRect(46, 22, 70, 52)
    line(46, 38, 116, 38)
    for (const y of [28, 48, 68]) { line(152, y, 153, y); line(170, y, 216, y) }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createMascotRig(): MascotRig {
  const { color } = L
  const named = (name: string) => Object.assign(new Group(), { name })
  const root = named('mascot')
  const frame = named('frame')
  const wheel = named('wheel')
  const cabinet = named('cabinet')
  const head = named('head')
  const carry = named('carry')

  const enamel = (paint: string, seed: number, wear: number, side = {}) => new MeshPhysicalMaterial({
    map: wornEnamel(paint, color.chip, seed, wear),
    roughness: 0.5,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5,
    envMapIntensity: 1.3,
    ...side,
  })
  const paint = enamel(color.paint, 11, 1)
  const front = enamel(color.front, 23, 0.7)
  const plain = new MeshPhysicalMaterial({ color: color.paint, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 1.3 })
  const hood = enamel(color.paint, 5, 0.5, { side: DoubleSide })
  /** The worn spots are in the texture, so another colour goes over it as a tint. */
  const tint = (from: string, to: string) => {
    const [a, b] = [new Color(from), new Color(to)]
    return b.setRGB(b.r / a.r, b.g / a.g, b.b / a.b)
  }
  const repaint: MascotRig['repaint'] = (coat) => {
    for (const material of [paint, hood]) material.color.copy(tint(color.paint, coat.paint))
    front.color.copy(tint(color.front, coat.front))
    plain.color.set(coat.paint)
  }
  const metal = new MeshStandardMaterial({ color: color.metal, metalness: 0.85, roughness: 0.34, envMapIntensity: 2 })
  const brass = new MeshStandardMaterial({ color: color.brass, metalness: 0.9, roughness: 0.3, envMapIntensity: 2 })
  const rubber = new MeshStandardMaterial({ color: color.rubber, roughness: 0.9 })
  const inside = new MeshStandardMaterial({ color: color.inside, roughness: 0.9 })
  const lavender = new MeshStandardMaterial({ color: color.lavender, roughness: 0.6 })
  const paper = new MeshStandardMaterial({ color: color.paper, roughness: 0.8 })
  const tinted = new MeshStandardMaterial({ color: color.lavenderSoft, roughness: 0.8 })
  const glass = new MeshPhysicalMaterial({ color: color.lens, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.4 })
  const glint = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })

  // Wheel ------------------------------------------------------------------
  const { radius: R, half, treads } = L.wheel
  const tyre = new Assembly()
  tyre.add(rubber, turned([
    [R * 0.43, -half], [R * 0.8, -half], [R * 0.95, -half * 0.82], [R, -half * 0.38],
    [R, half * 0.38], [R * 0.95, half * 0.82], [R * 0.8, half], [R * 0.43, half],
  ]), [0, 0, 0], [0, 0, HALF_TURN])
  for (let i = 0; i < treads; i++) {
    const angle = (i / treads) * Math.PI * 2
    tyre.add(rubber, box(half * 1.5, 0.022, 0.05, 0.01, 1), [0, Math.cos(angle) * R * 0.992, Math.sin(angle) * R * 0.992], [angle, 0, 0])
  }
  tyre
    .add(plain, rod(R * 0.5, R * 0.5, half * 1.78), [0, 0, 0], [0, 0, HALF_TURN])
    .add(lavender, rod(0.07, 0.07, half * 2.1), [0, 0, 0], [0, 0, HALF_TURN])
  // Bolts, so you can see it turn.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    tyre.add(metal, rod(0.013, 0.013, half * 1.92, 12), [0, Math.cos(angle) * 0.108, Math.sin(angle) * 0.108], [0, 0, HALF_TURN])
  }
  tyre.into(wheel)

  // Cabinet ----------------------------------------------------------------
  const [cw, ch, cd] = L.cabinet.size
  const middle = L.cabinet.center
  const shell = new Assembly()
  // Four walls and a back instead of a block, so an open drawer leaves a hole.
  shell
    .add(paint, box(cw, 0.06, cd, 0.028), [0, middle - ch / 2 + 0.03, 0])
    .add(paint, box(cw, 0.06, cd, 0.028), [0, middle + ch / 2 - 0.03, 0])
    .add(paint, box(cw - 0.02, ch - 0.02, 0.05, 0.02), [0, middle, -cd / 2 + 0.025])
    .add(paint, box(cw + 0.06, 0.05, cd + 0.06, 0.022), [0, middle + ch / 2 + 0.005, 0])
    .add(inside, box(cw - 0.08, ch - 0.08, 0.02, 0.008), [0, middle, -cd / 2 + 0.06])
    .add(plain, box(0.46, 0.07, 0.3, 0.03), [0, middle - ch / 2 - 0.04, 0])
  for (const side of [-1, 1]) {
    shell
      .add(paint, box(0.06, ch, cd, 0.028), [side * (cw / 2 - 0.03), middle, 0])
      .add(inside, box(0.012, ch - 0.08, cd - 0.06, 0.005), [side * (cw / 2 - 0.062), middle, 0])
      // The fork.
      .add(plain, box(0.045, 0.38, 0.11, 0.02), [side * 0.188, 0.44, 0])
      .add(metal, rod(0.05, 0.05, 0.022), [side * 0.218, R, 0], [0, 0, HALF_TURN])
      .add(metal, rod(0.075, 0.075, 0.08), [side * (L.arm.shoulder[0] - 0.005), L.arm.shoulder[1], L.arm.shoulder[2]], [0, 0, HALF_TURN])
      .add(lavender, rod(0.045, 0.045, 0.1), [side * L.arm.shoulder[0], L.arm.shoulder[1], L.arm.shoulder[2]], [0, 0, HALF_TURN])
  }
  // Rails between the drawers.
  for (const y of [1.125, 0.91]) shell.add(inside, box(cw - 0.12, 0.016, cd - 0.06, 0.006), [0, y, 0])
  const [nx, ny, nz] = L.neck.base
  shell.add(brass, turned([[0, 0], [0.09, 0], [0.085, 0.03], [0.05, 0.05], [0, 0.05]]), [nx, ny - 0.02, nz])
  shell.into(cabinet)

  // Drawers ----------------------------------------------------------------
  const D = L.drawer
  const createDrawer = (name: DrawerName) => {
    const drawer = named(`drawer-${name}`)
    const h = D.height[name]
    const deep = 0.42
    const [hx, hy, hz] = D.handle
    const parts = new Assembly()
    parts
      .add(front, box(D.width, h, 0.045, 0.016), [0, 0, 0.01])
      .add(inside, box(D.width - 0.06, 0.014, deep, 0.005), [0, -h * 0.4, -deep / 2])
      .add(inside, box(D.width - 0.06, h * 0.7, 0.014, 0.005), [0, -h * 0.06, -deep])
      // Handle.
      .add(brass, ring(0.07, 0.013, Math.PI), [hx, -0.012, hz - 0.043], [Math.PI * 0.62, 0, 0])
      // Label holder.
      .add(brass, box(0.142, 0.06, 0.008, 0.003), [-0.235, 0.004, 0.034])
    for (const side of [-1, 1]) {
      parts
        .add(metal, box(0.014, h * 0.72, deep, 0.005), [side * (D.width / 2 - 0.035), -h * 0.05, -deep / 2])
        .add(brass, ball(14), [side * 0.07, hy + 0.033, 0.036], [0, 0, 0], 0.019)
    }
    // A few things that live here, so an open drawer is never empty.
    const sheets = [paper, tinted, paper, paper, tinted]
    sheets.forEach((material, i) => parts.add(
      material,
      box(0.5 - (i % 3) * 0.05, h * (0.7 - (i % 2) * 0.1), 0.007, 0.002, 1),
      [(i % 2 ? 0.03 : -0.025), -h * 0.06, -0.2 - i * 0.045],
      [-0.1, 0, (i % 3 - 1) * 0.025],
    ))
    parts.into(drawer)
    const label = new Mesh(new PlaneGeometry(0.126, 0.046), new MeshStandardMaterial({ map: createLabel(name), roughness: 0.8 }))
    label.position.set(-0.235, 0.004, 0.0385)
    drawer.add(label)
    drawer.position.set(0, D.y[name], D.front)
    cabinet.add(drawer)
    return drawer
  }

  // Head -------------------------------------------------------------------
  const lidGeometry = {
    upper: new SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, HALF_TURN),
    lower: new SphereGeometry(1, 40, 14, 0, Math.PI * 2, HALF_TURN, HALF_TURN),
  }
  const createEye = ({ side, at, radius: r, depth: d, visor: tilt }: (typeof L.eyes)[number]): EyeRig => {
    const eye = new Group()
    eye.position.set(at[0], at[1], 0)
    const still = new Assembly()
    still
      .add(paint, turned([
        [0, -d], [r * 0.55, -d], [r * 0.78, -d * 0.82], [r * 0.98, -d * 0.3], [r * 1.02, d * 0.35],
        [r, d * 0.5], [r * 0.88, d * 0.5], [r * 0.87, d * 0.1], [0, d * 0.1],
      ], 72), [0, 0, 0], [HALF_TURN, 0, 0])
      .add(brass, ring(r * 0.94, r * 0.075), [0, 0, d * 0.5])
      .add(glass, ball(48), [0, 0, d * 0.24], [0, 0, 0], [r * 0.83, r * 0.83, r * 0.34])
    still.into(eye)

    const iris = new Mesh(ring(r * 0.42, r * 0.036), new MeshStandardMaterial({
      color: color.iris, roughness: 0.5, emissive: new Color(color.iris), emissiveIntensity: 0.25,
    }))
    // It sits behind the highlight, which stays where the light is.
    const spark = new Mesh(ball(16), glint)
    spark.position.set(-r * 0.17, r * 0.25, d * 0.24 + r * 0.32)
    spark.rotation.z = 0.5
    spark.scale.set(r * 0.125, r * 0.085, r * 0.02)

    const lid = (geometry: SphereGeometry) => {
      const holder = new Group()
      holder.position.z = d * 0.24
      holder.scale.set(r * 0.85, r * 0.85, r * 0.43)
      const mesh = new Mesh(geometry, hood)
      mesh.receiveShadow = true
      holder.add(mesh)
      eye.add(holder)
      return mesh
    }
    const visor = new Group()
    const shade = new Mesh(new CylinderGeometry(r * 1.09, r * 1.09, d * 0.85, 48, 1, true, -Math.PI * 0.36, Math.PI * 0.72), hood)
    shade.rotation.x = -HALF_TURN
    shade.position.z = d * 0.28
    shade.castShadow = shade.receiveShadow = true
    visor.add(shade)
    visor.rotation.z = tilt
    eye.add(iris, spark, visor)
    head.add(eye)
    return { iris, upperLid: lid(lidGeometry.upper), lowerLid: lid(lidGeometry.lower), visor, radius: r, depth: d, tilt, side }
  }
  const [sx, sy, sz] = L.head.socket
  new Assembly()
    .add(plain, box(0.2, 0.1, 0.14, 0.04), [0.06, -0.02, -0.06])
    .add(metal, turned([[0, -0.03], [0.055, -0.03], [0.06, 0.02], [0.03, 0.05], [0, 0.05]]), [sx, sy + 0.01, sz])
    .into(head)

  const pencil = named('pencil')
  pencil.position.set(0.352, 0.03, -0.07)
  new Assembly()
    .add(new MeshStandardMaterial({ color: color.pencil, roughness: 0.55, flatShading: true }), rod(0.018, 0.018, 0.36, 6), [0, 0.08, 0])
    .add(new MeshStandardMaterial({ color: '#ecd9b5', roughness: 0.8 }), rod(0.018, 0.004, 0.05, 6), [0, -0.125, 0])
    .add(metal, rod(0.0195, 0.0195, 0.03, 16), [0, 0.27, 0])
    .add(new MeshStandardMaterial({ color: '#d98a86', roughness: 0.8 }), rod(0.017, 0.018, 0.035, 16), [0, 0.302, 0])
    .into(pencil)
  head.add(pencil)
  head.position.set(...L.head.rest)
  const neck = new FlexTube(metal, L.neck.radius, L.neck.ridges)

  // Arms -------------------------------------------------------------------
  const createArm = (side: 1 | -1): ArmRig => {
    const segment = (gap: number, radius: number) => {
      const group = new Group()
      const rods = new Assembly()
      for (const s of [-1, 1]) rods.add(metal, rod(radius, radius, 1, 14), [0, 0.5, s * gap])
      return rods.into(group)
    }
    const upper = segment(0.028, 0.0125)
    const fore = segment(0.022, 0.0115)
    const elbow = new Group()
    new Assembly().add(plain, ball(), [0, 0, 0], [0, 0, 0], 0.052).into(elbow)

    const hand = named(side === 1 ? 'hand-left' : 'hand-right')
    new Assembly()
      .add(plain, turned([[0, -0.03], [0.045, -0.02], [0.055, 0.02], [0.05, 0.05], [0, 0.06]]))
      .into(hand)
    const fingers = [0, 1, 2].map((i) => {
      const finger = new Group()
      const turn = new Group()
      turn.rotation.y = (i / 3) * Math.PI * 2 + 0.5
      finger.position.set(0.034, 0.045, 0)
      new Assembly()
        .add(rubber, hose([new Vector3(0, 0, 0), new Vector3(0.042, 0.066, 0), new Vector3(0.014, 0.13, 0)], t => 0.0245 * (1 - 0.12 * t)))
        .add(rubber, ball(14), [0.014, 0.13, 0], [0, 0, 0], 0.0218)
        .into(finger)
      turn.add(finger)
      hand.add(turn)
      return finger
    })
    cabinet.add(upper, fore, elbow, hand)
    const [x, y, z] = L.arm.shoulder
    return { upper, fore, elbow, hand, fingers, shoulder: new Vector3(x * side, y, z), side }
  }

  // Ground shadow ----------------------------------------------------------
  const shadow = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: createShadowTexture(),
      color: color.shadow,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  shadow.rotation.x = -HALF_TURN
  shadow.renderOrder = -1

  cabinet.add(neck.mesh, head, carry)
  frame.add(wheel, cabinet)
  root.add(shadow, frame)

  return {
    root,
    frame,
    wheel,
    cabinet,
    drawers: Object.fromEntries(DRAWERS.map(name => [name, createDrawer(name)])) as Record<DrawerName, Group>,
    neck,
    head,
    pencil,
    carry,
    shadow,
    eyes: L.eyes.map(createEye),
    arms: { left: createArm(1), right: createArm(-1) },
    repaint,
    dispose: () => disposeTree(root),
  }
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
