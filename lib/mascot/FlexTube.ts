import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, type Material, Mesh, Vector3 } from 'three'

const SIDES = 14
const PER_RIDGE = 4
const AROUND = Array.from({ length: SIDES }, (_, s) => [Math.cos((s / SIDES) * Math.PI * 2), Math.sin((s / SIDES) * Math.PI * 2)] as const)

const _a = new Vector3()
const _b = new Vector3()
const _p = new Vector3()
const _t = new Vector3()
const _n = new Vector3()
const _s = new Vector3()

/**
 * The gooseneck of a desk lamp: a ridged tube that bends between two points and
 * leaves each of them in a given direction. Vertices are rewritten in place each
 * frame; nothing is allocated.
 */
export class FlexTube {
  readonly mesh: Mesh
  private readonly rings: number
  private readonly geometry = new BufferGeometry()
  private readonly position: Float32BufferAttribute
  private readonly normal: Float32BufferAttribute

  constructor(material: Material, private readonly radius: number, private readonly ridges: number) {
    this.rings = ridges * PER_RIDGE + 1
    this.position = new Float32BufferAttribute(new Float32Array(this.rings * SIDES * 3), 3)
    this.normal = new Float32BufferAttribute(new Float32Array(this.rings * SIDES * 3), 3)
    this.position.setUsage(DynamicDrawUsage)
    this.normal.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute('position', this.position)
    this.geometry.setAttribute('normal', this.normal)
    const index: number[] = []
    for (let r = 0; r < this.rings - 1; r++) {
      for (let s = 0; s < SIDES; s++) {
        const n = (s + 1) % SIDES
        const a = r * SIDES
        const b = a + SIDES
        index.push(a + s, b + s, a + n, a + n, b + s, b + n)
      }
    }
    this.geometry.setIndex(index)
    this.mesh = new Mesh(this.geometry, material)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    // The bounds change every frame and the neck is never off screen on its own.
    this.mesh.frustumCulled = false
  }

  update(from: Vector3, leave: Vector3, to: Vector3, arrive: Vector3) {
    const position = this.position.array as Float32Array
    const normal = this.normal.array as Float32Array
    const slack = from.distanceTo(to) * 0.42
    _a.copy(from).addScaledVector(leave, slack)
    _b.copy(to).addScaledVector(arrive, -slack)
    for (let r = 0; r < this.rings; r++) {
      const t = r / (this.rings - 1)
      const u = 1 - t
      _p.set(0, 0, 0)
        .addScaledVector(from, u * u * u)
        .addScaledVector(_a, 3 * u * u * t)
        .addScaledVector(_b, 3 * u * t * t)
        .addScaledVector(to, t * t * t)
      _t.set(0, 0, 0)
        .addScaledVector(from, -u * u)
        .addScaledVector(_a, u * u - 2 * u * t)
        .addScaledVector(_b, 2 * u * t - t * t)
        .addScaledVector(to, t * t)
        .normalize()
      // The neck always runs upward, so sideways is a safe reference.
      _n.set(1, 0, 0).addScaledVector(_t, -_t.x).normalize()
      _s.crossVectors(_t, _n)
      const phase = t * this.ridges * Math.PI * 2
      const radius = this.radius * (1 + 0.13 * Math.cos(phase))
      const slope = 0.85 * Math.sin(phase)
      const length = Math.hypot(1, slope)
      for (let s = 0; s < SIDES; s++) {
        const [c, d] = AROUND[s]!
        const x = _n.x * c + _s.x * d
        const y = _n.y * c + _s.y * d
        const z = _n.z * c + _s.z * d
        const i = (r * SIDES + s) * 3
        position[i] = _p.x + x * radius
        position[i + 1] = _p.y + y * radius
        position[i + 2] = _p.z + z * radius
        normal[i] = (x + _t.x * slope) / length
        normal[i + 1] = (y + _t.y * slope) / length
        normal[i + 2] = (z + _t.z * slope) / length
      }
    }
    this.position.needsUpdate = true
    this.normal.needsUpdate = true
  }
}
