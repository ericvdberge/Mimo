import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Mesh, type Material, Vector3 } from 'three'

const RINGS = 14
const SIDES = 14

const _c = new Vector3()
const _p = new Vector3()
const _t = new Vector3()
const _n = new Vector3()
const _b = new Vector3()
const _chord = new Vector3()

/**
 * A plush limb: one continuous tube bent along a curve through the joint, so
 * elbows and knees stay soft instead of showing a hinge. Vertices are rewritten
 * in place each frame; nothing is allocated.
 */
export class SoftLimb {
  readonly mesh: Mesh
  /** Direction the limb is heading at its tip. */
  readonly tipDirection = new Vector3(0, -1, 0)

  private readonly geometry = new BufferGeometry()
  private readonly position: Float32BufferAttribute
  private readonly normal: Float32BufferAttribute
  private readonly bend = new Vector3(0, 0, 1)

  constructor(material: Material, private readonly rootRadius: number, private readonly tipRadius: number) {
    const count = RINGS * SIDES
    this.position = new Float32BufferAttribute(new Float32Array(count * 3), 3)
    this.normal = new Float32BufferAttribute(new Float32Array(count * 3), 3)
    this.position.setUsage(DynamicDrawUsage)
    this.normal.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('position', this.position)
    this.geometry.setAttribute('normal', this.normal)

    const index: number[] = []
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < SIDES; s++) {
        const n = (s + 1) % SIDES
        const a = r * SIDES
        const b = a + SIDES
        index.push(a + s, a + n, b + s, a + n, b + n, b + s)
      }
    }
    this.geometry.setIndex(index)

    this.mesh = new Mesh(this.geometry, material)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    // The bounds change every frame and the limb is never off screen on its own.
    this.mesh.frustumCulled = false
  }

  update(root: Vector3, joint: Vector3, tip: Vector3) {
    // Quadratic Bezier. Pushing the control point past the joint makes the curve pass near it.
    _c.copy(root).add(tip).multiplyScalar(-0.5).add(joint).multiplyScalar(0.55).add(joint)
    _chord.copy(tip).sub(root)
    _b.copy(_c).sub(root).cross(_chord)
    if (_b.lengthSq() > 1e-7) this.bend.copy(_b).normalize()
    _b.copy(this.bend)

    const stretch = Math.min(1.12, Math.max(0.86, 0.46 / Math.max(0.1, _chord.length())))

    for (let r = 0; r < RINGS; r++) {
      const t = r / (RINGS - 1)
      const u = 1 - t
      _p.set(0, 0, 0)
        .addScaledVector(root, u * u)
        .addScaledVector(_c, 2 * u * t)
        .addScaledVector(tip, t * t)
      _t.set(0, 0, 0)
        .addScaledVector(root, -2 * u)
        .addScaledVector(_c, 2 * (u - t))
        .addScaledVector(tip, 2 * t)
        .normalize()
      _n.copy(_b).cross(_t).normalize()
      const radius = (this.rootRadius * u + this.tipRadius * t) * (1 + (stretch - 1) * Math.sin(t * Math.PI))

      for (let s = 0; s < SIDES; s++) {
        const angle = (s / SIDES) * Math.PI * 2
        const c = Math.cos(angle)
        const d = Math.sin(angle)
        const nx = _n.x * c + _b.x * d
        const ny = _n.y * c + _b.y * d
        const nz = _n.z * c + _b.z * d
        const i = r * SIDES + s
        this.position.setXYZ(i, _p.x + nx * radius, _p.y + ny * radius, _p.z + nz * radius)
        this.normal.setXYZ(i, nx, ny, nz)
      }
    }
    this.tipDirection.copy(_t)
    this.position.needsUpdate = true
    this.normal.needsUpdate = true
  }
}
