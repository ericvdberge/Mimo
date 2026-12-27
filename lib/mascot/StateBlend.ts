import { MASCOT_STATES, type MascotState } from '~/types/mascot'

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/**
 * The animation state machine. Exactly one state is current; the rest fade out.
 * Interrupting a transition is safe because every blend starts from the weights
 * as they are, not from where the last transition meant to end.
 */
export class StateBlend {
  current: MascotState = 'IDLE'
  readonly weights = {} as Record<MascotState, number>
  /** Seconds each state has been running. Restarts when the state is entered from zero. */
  readonly clocks = {} as Record<MascotState, number>

  private readonly from = {} as Record<MascotState, number>
  private progress = 1
  private duration = 1

  constructor() {
    for (const state of MASCOT_STATES) {
      this.weights[state] = this.from[state] = state === 'IDLE' ? 1 : 0
      this.clocks[state] = 0
    }
  }

  enter(state: MascotState, duration: number, restart = false) {
    if (state === this.current && !restart) return
    this.current = state
    this.clocks[state] = 0
    this.duration = Math.max(0.001, duration)
    this.progress = 0
    for (const s of MASCOT_STATES) this.from[s] = this.weights[s]
  }

  update(dt: number, pace: (state: MascotState) => number) {
    if (this.progress < 1) {
      this.progress = Math.min(1, this.progress + dt / this.duration)
      const k = ease(this.progress)
      for (const s of MASCOT_STATES) {
        this.weights[s] = this.from[s] + ((s === this.current ? 1 : 0) - this.from[s]) * k
      }
    }
    for (const s of MASCOT_STATES) {
      if (this.weights[s] > 0) this.clocks[s] += dt * pace(s)
    }
  }
}
