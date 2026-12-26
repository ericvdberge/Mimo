import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, LatheGeometry, Vector2, Vector3 } from 'three'
import { MASCOT_LOOK } from '~/config/mascot-look'

const { head: HEAD, body: BODY, pocket: POCKET } = MASCOT_LOOK

type Plot = (row: number, angle: number, out: Vector3) => void

/**
 * Builds a surface from closed rings. `capStart`/`capEnd` collapse that ring to
 * a single vertex, which keeps the shading smooth at the poles.
 */
function ringSurface(rows: number, segments: number, plot: Plot, caps: { start?: boolean; end?: boolean } = {}) {
  const positions: number[] = []
  const index: number[] = []
  const point = new Vector3()
  const ringStart: number[] = []

  for (let row = 0; row < rows; row++) {
    ringStart.push(positions.length / 3)
    const isCap = (row === 0 && caps.start) || (row === rows - 1 && caps.end)
    for (let s = 0; s < (isCap ? 1 : segments); s++) {
      plot(row, (s / segments) * Math.PI * 2, point)
      positions.push(point.x, point.y, point.z)
    }
  }

  for (let row = 0; row < rows - 1; row++) {
    const a = ringStart[row]!
    const b = ringStart[row + 1]!
    const startIsCap = row === 0 && caps.start
    const endIsCap = row === rows - 2 && caps.end
    for (let s = 0; s < segments; s++) {
      const n = (s + 1) % segments
      if (startIsCap) index.push(a, b + s, b + n)
      else if (endIsCap) index.push(a + s, b, a + n)
      else index.push(a + s, b + s, b + n, a + s, b + n, a + n)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Point on the hood for a unit direction. A p-norm ball: smooth, but squarer than a sphere. */
export function headSurface(dx: number, dy: number, dz: number, out: Vector3) {
  const p = HEAD.squareness
  const r = (Math.abs(dx) ** p + Math.abs(dy) ** p + Math.abs(dz) ** p) ** (-1 / p)
  const ny = dy * r
  return out.set(
    dx * r * HEAD.radius[0] * (1 - HEAD.cheek * ny),
    ny * HEAD.radius[1],
    dz * r * HEAD.radius[2],
  )
}

function headAt(phi: number, theta: number, out: Vector3) {
  const s = Math.sin(phi)
  return headSurface(s * Math.cos(theta), s * Math.sin(theta), Math.cos(phi), out)
}

const _a = new Vector3()
const _b = new Vector3()

/** Outward normal and the tangent that heads toward the middle of the face. */
function headFrame(phi: number, theta: number, normal: Vector3, inward: Vector3) {
  const e = 1e-3
  headAt(phi + e, theta, _a)
  headAt(phi - e, theta, _b)
  inward.copy(_b).sub(_a).normalize()
  headAt(phi, theta + e, _a)
  headAt(phi, theta - e, _b)
  _a.sub(_b).normalize()
  normal.copy(_a).cross(inward).normalize()
  headAt(phi, theta, _b)
  if (normal.dot(_b) < 0) normal.negate()
}

/** Angle from the face axis where the hood opening begins, for each direction around the face. */
function openingAngle(theta: number) {
  const n = HEAD.openingSquareness
  const point = new Vector3()
  let low = 0.05
  let high = Math.PI / 2
  for (let i = 0; i < 28; i++) {
    const mid = (low + high) / 2
    headAt(mid, theta, point)
    const reach = Math.abs(point.x / HEAD.opening[0]) ** n + Math.abs(point.y / HEAD.opening[1]) ** n
    if (reach < 1) low = mid
    else high = mid
  }
  return (low + high) / 2
}

/** The hood: outer shell, a rolled lip around the face, and a short inner wall. */
export function createHoodGeometry(segments = 112) {
  const inner = 3
  const lip = 10
  const shell = 44
  const rows = inner + lip + shell
  const normal = new Vector3()
  const inward = new Vector3()
  const edge = new Vector3()

  return ringSurface(rows, segments, (row, theta, out) => {
    const phi0 = openingAngle(theta)
    if (row >= inner + lip) {
      const t = (row - inner - lip + 1) / shell
      headAt(phi0 + (Math.PI - phi0) * t, theta, out)
      return
    }
    headAt(phi0, theta, edge)
    headFrame(phi0, theta, normal, inward)
    // The lip is a half-circle that leaves the shell tangentially and curls into the face.
    const curl = row < inner ? Math.PI : Math.PI * (1 - (row - inner) / lip)
    out.copy(edge)
      .addScaledVector(normal, -HEAD.lip + Math.cos(curl) * HEAD.lip)
      .addScaledVector(inward, Math.sin(curl) * HEAD.lip)
    if (row < inner) out.addScaledVector(inward, -(inner - row) * 0.03)
  }, { end: true })
}

/** The face: a shallow dome set back inside the hood. */
export function createFaceGeometry(segments = 72, rings = 18) {
  const normal = new Vector3()
  const inward = new Vector3()
  return ringSurface(rings, segments, (ring, theta, out) => {
    const phi = Math.max(1e-4, openingAngle(theta) * 1.06 * (ring / (rings - 1)))
    headAt(phi, theta, out)
    headFrame(phi, theta, normal, inward)
    out.addScaledVector(ring === 0 ? normal.set(0, 0, 1) : normal, -HEAD.faceInset)
  }, { start: true })
}

const _e = 0.02
const _px = new Vector3()
const _py = new Vector3()

/** Places something on the face at (x, y) in -1..1 face space. Returns the surface normal. */
export function faceAnchor(x: number, y: number, position: Vector3, normal: Vector3) {
  const at = (u: number, v: number, out: Vector3) => headSurface(u, v, Math.sqrt(Math.max(0, 1 - u * u - v * v)), out)
  at(x + _e, y, _px).sub(at(x - _e, y, position))
  at(x, y + _e, _py).sub(at(x, y - _e, position))
  normal.copy(_px).cross(_py).normalize()
  at(x, y, position).addScaledVector(normal, -HEAD.faceInset)
}

const bodyCurve = new CatmullRomCurve3(BODY.profile.map(([r, y]) => new Vector3(r, y, 0)), false, 'centripetal')
const bodyPoints = bodyCurve.getPoints(48).map(p => new Vector2(Math.max(0, p.x), p.y))

export function createBodyGeometry(segments = 64) {
  const geometry = new LatheGeometry(bodyPoints, segments)
  geometry.scale(1, 1, BODY.depth)
  geometry.computeBoundingSphere()
  return geometry
}

/** Belly radius at a height, or 0 above and below the body. */
export function bodyRadius(y: number) {
  for (let i = 1; i < bodyPoints.length; i++) {
    const a = bodyPoints[i - 1]!
    const b = bodyPoints[i]!
    if (y <= b.y) return a.x + (b.x - a.x) * ((y - a.y) / Math.max(1e-6, b.y - a.y))
  }
  return 0
}

/** Point on the belly, `lift` units above the surface. */
export function bellyPoint(x: number, y: number, lift: number, out: Vector3) {
  const r = Math.max(0.02, bodyRadius(y))
  const angle = Math.asin(Math.min(0.95, x / r))
  const nx = Math.sin(angle)
  const nz = Math.cos(angle)
  return out.set((r + lift) * nx, y, (r + lift) * nz * BODY.depth)
}

/** A pouch that follows the belly. Its single morph target puffs it up when a hand is inside. */
export function createPocketGeometry() {
  const build = (thickness: number) =>
    ringSurface(16, 56, (ring, theta, out) => {
      const t = ring / 15
      const c = Math.cos(theta)
      const s = Math.sin(theta)
      // Flatter along the opening at the top, rounder along the bottom.
      const n = s > 0 ? 5 : 2.8
      const r = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n)
      const x = t * r * c * POCKET.half[0] * (1 - 0.14 * t * r * s)
      const y = POCKET.centerY + t * r * s * POCKET.half[1] + 0.018 * (x / POCKET.half[0]) ** 2 * (s > 0 ? 1 : 0)
      bellyPoint(x, y, thickness * Math.sqrt(Math.max(0, 1 - t ** 7)) - 0.006, out)
    }, { start: true })

  const geometry = build(POCKET.thickness)
  const open = build(POCKET.bulge)
  geometry.morphAttributes.position = [open.getAttribute('position') as Float32BufferAttribute]
  geometry.morphAttributes.normal = [open.getAttribute('normal') as Float32BufferAttribute]
  return geometry
}

/** Curve along the pocket opening, used for the lavender lining. */
export function pocketOpening(thickness: number) {
  const points: Vector3[] = []
  for (let i = 0; i <= 12; i++) {
    const u = (i / 12) * 2 - 1
    const x = u * POCKET.half[0] * 0.78
    points.push(bellyPoint(x, POCKET.centerY + POCKET.half[1] * 0.975 + 0.013 * u * u, thickness, new Vector3()))
  }
  return new CatmullRomCurve3(points)
}
