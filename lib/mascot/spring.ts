/** A damped spring on one number. Substeps keep it stable when a frame runs long. */
export class Spring {
  velocity = 0

  constructor(public value = 0) {}

  step(target: number, frequency: number, damping: number, dt: number) {
    const omega = frequency * Math.PI * 2
    const steps = Math.max(1, Math.ceil(dt * 90))
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      this.velocity += (omega * omega * (target - this.value) - 2 * damping * omega * this.velocity) * h
      this.value += this.velocity * h
    }
    return this.value
  }

  snap(value: number) {
    this.value = value
    this.velocity = 0
  }
}
