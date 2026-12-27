import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  Quaternion,
  Euler,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Triple = readonly [number, number, number]

/**
 * Collects the pieces of one moving part and welds everything of the same
 * material into a single mesh. The character has well over a hundred pieces;
 * this keeps it to a few dozen draw calls.
 */
export class Assembly {
  private readonly pieces = new Map<Material, BufferGeometry[]>()

  add(material: Material, geometry: BufferGeometry, at: Triple = [0, 0, 0], turn: Triple = [0, 0, 0], scale: number | Triple = 1) {
    const size = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale)
    const matrix = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), size)
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    piece.applyMatrix4(matrix)
    // A mirrored piece has its faces inside out.
    if (matrix.determinant() < 0) flip(piece)
    for (const name of Object.keys(piece.attributes)) if (!['position', 'normal', 'uv'].includes(name)) piece.deleteAttribute(name)
    geometry.dispose()
    const list = this.pieces.get(material)
    if (list) list.push(piece)
    else this.pieces.set(material, [piece])
    return this
  }

  into<T extends Object3D>(parent: T): T {
    for (const [material, list] of this.pieces) {
      const mesh = new Mesh(mergeGeometries(list), material)
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
      for (const piece of list) piece.dispose()
    }
    this.pieces.clear()
    return parent
  }
}

function flip(geometry: BufferGeometry) {
  for (const { array, itemSize } of Object.values(geometry.attributes) as Float32BufferAttribute[]) {
    for (let i = 0; i < array.length; i += itemSize * 3) {
      for (let k = 0; k < itemSize; k++) {
        const swap = array[i + itemSize + k]!
        array[i + itemSize + k] = array[i + itemSize * 2 + k]!
        array[i + itemSize * 2 + k] = swap
      }
    }
  }
}

export const box = (w: number, h: number, d: number, radius: number, smooth = 3) => new RoundedBoxGeometry(w, h, d, smooth, radius)
export const rod = (top: number, bottom: number, length: number, sides = 32) => new CylinderGeometry(top, bottom, length, sides)
export const ball = (segments = 28) => new SphereGeometry(1, segments, Math.round(segments * 0.7))
export const ring = (radius: number, thickness: number, arc = Math.PI * 2) => new TorusGeometry(radius, thickness, 12, 56, arc)
/** A turned shape, from [radius, height] pairs. */
export const turned = (profile: (readonly [number, number])[], segments = 56) =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments)

/** A tube along a curve whose thickness may change on the way. */
export function hose(points: Vector3[], radius: (t: number) => number, segments = 24, sides = 14) {
  const curve = new CatmullRomCurve3(points)
  const frames = curve.computeFrenetFrames(segments)
  const position: number[] = []
  const uv: number[] = []
  const index: number[] = []
  const p = new Vector3()
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    curve.getPointAt(t, p)
    const n = frames.normals[i]!
    const b = frames.binormals[i]!
    for (let s = 0; s <= sides; s++) {
      const angle = (s / sides) * Math.PI * 2
      const c = Math.cos(angle) * radius(t)
      const d = Math.sin(angle) * radius(t)
      position.push(p.x + n.x * c + b.x * d, p.y + n.y * c + b.y * d, p.z + n.z * c + b.z * d)
      uv.push(t, s / sides)
    }
  }
  const row = sides + 1
  for (let i = 0; i < segments; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * row + s
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** The same chips every time, so Mimo looks like itself after a reload. */
function repeatable(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

/** Enamel with years of use: faint clouding, chips along the edges, a few scratches. */
export function wornEnamel(color: string, chip: string, seed: number, wear = 1) {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const next = repeatable(seed)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, size, size)
  const oval = (x: number, y: number, rx: number, ry: number, turn: number) => {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(${next() > 0.5 ? '255,255,255' : '40,40,30'},${next() * 0.015})`
    const reach = 40 + next() * 160
    oval(next() * size, next() * size, reach, reach * (0.3 + next()), next() * 3)
  }
  ctx.fillStyle = chip
  for (let i = 0; i < 230 * wear; i++) {
    const edge = Math.floor(next() * 4)
    const along = next() * size
    const depth = Math.abs(next() + next() - 1) * 19
    const long = 3 + next() * 24
    const short = 2 + next() * 8
    const near = edge % 2 ? size - depth : depth
    if (edge < 2) oval(along, near, long, short, next() * 0.5)
    else oval(near, along, short, long, next() * 0.5)
  }
  ctx.globalAlpha = 0.35
  for (let i = 0; i < 8 * wear; i++) ctx.fillRect(next() * size, next() * size, 20 + next() * 70, 1.6)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
