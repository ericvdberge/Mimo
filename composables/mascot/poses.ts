import type { MascotState } from '#shared/mascot'

/**
 * A pose is a flat bag of numbers. States write one every frame; the engine
 * blends them by weight, so any state can flow into any other.
 *
 * Hands are positions measured from the floor (+x is screen right, +z is toward
 * the user). Angles are radians.
 */
export const POSE_KEYS = [
  'lift', 'shiftX', 'shiftZ', 'turn', 'leanX', 'leanZ', 'squash',
  'headX', 'headY', 'headZ', 'neckX', 'neckY', 'neckZ',
  'lhx', 'lhy', 'lhz', 'rhx', 'rhy', 'rhz', 'lGrip', 'rGrip',
  'eyeOpen', 'eyeSmile', 'worry', 'brow', 'iris', 'flicker', 'gazeX', 'gazeY',
  'top', 'middle', 'bottom',
  'follow', 'balance', 'craft', 'point', 'pencil',
] as const

export type PoseKey = (typeof POSE_KEYS)[number]
export type Pose = Record<PoseKey, number>

export const NEUTRAL: Readonly<Pose> = {
  lift: 0, shiftX: 0, shiftZ: 0, turn: 0, leanX: 0, leanZ: 0, squash: 0,
  headX: 0, headY: 0, headZ: 0,
  // How far the neck carries the head from where it rests.
  neckX: 0, neckY: 0, neckZ: 0,
  // Hands hang beside the cabinet, a little to the front. Grip: 0 open, 1 closed.
  lhx: 0.6, lhy: 0.76, lhz: 0.34, rhx: -0.6, rhy: 0.76, rhz: 0.34, lGrip: 0.45, rGrip: 0.45,
  // brow: the visors raised. iris: wider. flicker: the irises take turns.
  eyeOpen: 1, eyeSmile: 0, worry: 0, brow: 0, iris: 0, flicker: 0, gazeX: 0, gazeY: 0,
  // How far each drawer is open.
  top: 0, middle: 0, bottom: 0,
  // follow: attention on the pointer. balance: how much it wavers on its wheel. craft: the little forms it works on.
  // point: gesture at the problem. pencil: wiggles the pencil.
  follow: 1, balance: 1, craft: 0, point: 0, pencil: 0,
}

export const createPose = (): Pose => ({ ...NEUTRAL })

const { sin, cos, PI, max, min, exp } = Math
const clamp01 = (x: number) => max(0, min(1, x))
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
/** Rises and falls once across `length` seconds, starting at `at`. */
const pulse = (t: number, at: number, length: number) => {
  const x = (t - at) / length
  return x > 0 && x < 1 ? sin(x * PI) : 0
}
/** Slow wander built from two unrelated sines, so loops never read as loops. */
const drift = (t: number, seed: number) => 0.62 * sin(t * 0.71 + seed) + 0.38 * sin(t * 1.33 + seed * 2.1)

/**
 * `t` is seconds in this state. `motion` is 1, or lower when motion is reduced.
 * `offer` is 0 while the mascot is still getting something out, 1 once it is holding it toward the user.
 */
type PoseFn = (p: Pose, t: number, motion: number, offer: number) => void

export const STATE_POSES: Record<MascotState, PoseFn> = {
  IDLE(p, t, m) {
    p.headZ = 0.06 * drift(t * 0.8, 2) * m
    p.headY = 0.1 * drift(t * 0.6, 5) * m
    p.headX = 0.03 * drift(t * 0.9, 1) * m
    p.neckY = 0.012 * sin(t * 1.5) * m
    p.neckX = 0.02 * drift(t * 0.7, 3) * m
    p.lhy += 0.025 * sin(t * 1.25 - 0.7) * m
    p.rhy += 0.025 * sin(t * 1.25 - 1.4) * m
    p.lhx += 0.02 * drift(t, 3) * m
    p.rhx += 0.02 * drift(t, 7) * m
    p.brow = 0.25 * smooth(drift(t * 0.7, 9) * 3 - 1.2) * m

    // Every so often a drawer creeps open by itself. It notices, and pushes it shut.
    const at = (t % 27) - 11
    if (at > 0 && at < 7 && m === 1) {
      const shut = smooth((at - 4.3) / 0.22)
      p.middle = 0.62 * smooth(at / 2.6) * (1 - shut)
      const look = smooth((at - 1.9) / 0.5) * (1 - smooth((at - 5) / 0.6))
      p.headX += 0.44 * look; p.headZ += 0.1 * look; p.neckZ = 0.13 * look; p.neckY -= 0.03 * look
      p.brow += 0.7 * pulse(at, 1.9, 1.4)
      const reach = smooth((at - 3.2) / 0.6) * (1 - smooth((at - 4.75) / 0.7))
      const push = 0.44 + 0.186 * (1 - shut)
      p.rhx += (-0.2 - p.rhx) * reach; p.rhy += (1.0 - p.rhy) * reach; p.rhz += (push - p.rhz) * reach
      p.rGrip = 0.45 + 0.5 * reach
      p.follow = 1 - look
      p.leanX = -0.05 * pulse(at, 4.2, 0.5)
    }
  },

  LISTENING(p, t, m) {
    const nod = (pulse(t % 3.4, 1.5, 0.5) + 0.7 * pulse(t % 3.4, 2.05, 0.45)) * m
    // Rolls a little closer, neck out, eyes wide.
    p.shiftZ = 0.12
    p.leanX = 0.06
    p.neckZ = 0.11
    p.neckY = 0.045 + 0.008 * sin(t * 1.6) * m
    p.headZ = -0.17 + 0.03 * sin(t * 1.4) * m
    p.headX = 0.02 + 0.1 * nod
    p.headY = 0.05
    p.lhx = 0.17; p.lhy = 0.9 + 0.01 * sin(t * 1.4) * m; p.lhz = 0.5
    p.rhx = -0.17; p.rhy = 0.88 + 0.01 * sin(t * 1.4) * m; p.rhz = 0.5
    p.lGrip = p.rGrip = 0.75
    p.brow = 0.8
    p.iris = 0.28
    p.eyeOpen = 1.05
    p.follow = 0.5
    p.balance = 0.6
  },

  THINKING(p, t, m) {
    const sway = sin(t * 0.95) * m
    p.headZ = 0.2 + 0.05 * sway
    p.headY = -0.2 + 0.1 * drift(t, 1) * m
    p.headX = -0.15
    p.neckY = 0.03
    p.neckX = -0.03
    p.turn = -0.1
    // One hand fiddles with the pencil behind its ear, the other rests on a drawer.
    p.lhx = 0.46; p.lhy = 1.76 + 0.012 * sin(t * 6) * m; p.lhz = 0.06
    p.lGrip = 0.9
    p.pencil = 1
    p.rhx = -0.2; p.rhy = 0.93 + 0.01 * sway; p.rhz = 0.46
    p.rGrip = 0.6 + 0.3 * max(0, sin(t * 5.2)) * smooth(sin(t * 0.8) * 2) * m
    p.gazeX = -0.12 + 0.05 * drift(t * 1.4, 4) * m
    p.gazeY = 0.19 + 0.02 * drift(t, 6) * m
    p.flicker = m
    p.iris = -0.1
    p.brow = 0.35 + 0.25 * smooth(sin(t * 0.7) * 3)
    p.follow = 0
  },

  WORKING(p, t, m) {
    const beat = t * 4.1
    const lookUp = smooth(sin(t * 0.55 - 1.2) * 4 - 2.6)
    // The top drawer is its workbench. It stands at an angle, so you can see in.
    p.turn = -0.42 + 0.04 * sin(t * 0.6) * m
    p.top = 0.72 + 0.03 * sin(beat * 2) * m
    p.leanX = 0.03 + 0.012 * sin(beat) * m
    p.headX = 0.42 - 0.42 * lookUp + 0.03 * sin(beat) * m
    p.headY = 0.14 * sin(t * 1.15) * m * (1 - lookUp) + 0.42 * lookUp
    p.headZ = 0.07 * sin(t * 0.9) * m
    p.neckZ = 0.1 * (1 - lookUp)
    p.neckY = 0.05 + 0.02 * lookUp
    p.leanZ = 0.02 * sin(beat / 2) * m
    p.squash = 0.03 * sin(beat) * m
    p.lhx = 0.25 + 0.05 * cos(beat) * m; p.lhy = 1.44 + 0.05 * sin(beat) * m; p.lhz = 0.62 + 0.04 * sin(beat + 0.8) * m
    p.rhx = -0.25 - 0.05 * cos(beat + PI) * m; p.rhy = 1.44 + 0.05 * sin(beat + PI) * m; p.rhz = 0.62 + 0.04 * sin(beat + PI + 0.8) * m
    p.lGrip = 0.5 + 0.4 * sin(beat + 0.5) * m; p.rGrip = 0.5 + 0.4 * sin(beat + PI + 0.5) * m
    p.gazeY = -0.1 + 0.14 * lookUp
    p.eyeOpen = 0.8 + 0.25 * lookUp
    p.brow = -0.3 + 1 * lookUp
    p.follow = 0
    p.balance = 0.5
    p.craft = 1
  },

  PRESENTING(p, t, m, offer) {
    const sway = sin(t * 1.15) * m
    const mix = (from: number, to: number) => from + (to - from) * offer
    p.turn = 0.32 * offer
    p.leanZ = -0.03 * offer + 0.01 * sway
    // Looks at the user, then invites them to look over.
    const glance = smooth(sin(t * 0.8 + 0.5) * 3 - 0.6) * offer
    p.headY = -0.26 * offer + 0.5 * glance
    p.headZ = -0.08 * offer + 0.03 * sway
    p.neckY = 0.03 * offer
    p.neckX = 0.03 * glance
    p.lhx = mix(p.lhx, 0.66); p.lhy = mix(p.lhy, 1.12) + 0.014 * sway; p.lhz = mix(p.lhz, 0.36)
    p.rhx = mix(p.rhx, 0.14); p.rhy = mix(p.rhy, 0.94) + 0.014 * sway; p.rhz = mix(p.rhz, 0.6)
    p.lGrip = p.rGrip = mix(0.45, 0.8)
    p.gazeX = 0.12 * glance
    p.brow = 0.45 * offer + 0.35 * glance
    p.iris = 0.1 * offer
    p.follow = 0.35
    p.balance = 0.45
  },

  SUCCESS(p, t, m) {
    // Crouch, hop, and every drawer pops out in turn. The pirouette is added by the engine.
    const crouch = pulse(t, 0, 0.26)
    const hop = pulse(t, 0.2, 0.55)
    const land = pulse(t, 0.72, 0.24)
    p.lift = 0.26 * hop * m
    p.squash = (-0.13 * crouch - 0.12 * land + 0.05 * hop) * m
    const up = smooth(t / 0.25) * (1 - 0.45 * smooth((t - 1.5) / 0.6))
    const wave = sin(t * 9) * exp(-t * 0.8) * m
    p.lhx = 0.6 + 0.16 * up; p.lhy = 0.76 + (1.02 + 0.05 * wave) * up; p.lhz = 0.34 - 0.06 * up
    p.rhx = -0.6 - 0.16 * up; p.rhy = 0.76 + (1.02 - 0.05 * wave) * up; p.rhz = 0.34 - 0.06 * up
    p.lGrip = p.rGrip = 0.45 - 0.6 * up
    const pop = (from: number) => (smooth((t - from) / 0.14) - smooth((t - from - 0.42) / 0.2)) * m
    p.top = 0.75 * pop(0.85); p.middle = 0.75 * pop(1.0); p.bottom = 0.75 * pop(1.15)
    p.headZ = 0.14 * sin(t * 6.5) * exp(-t * 0.9) * m
    p.headX = -0.1 * up
    p.neckY = 0.07 * up
    p.eyeSmile = 1
    p.brow = 0.9
    p.iris = 0.15
    p.follow = 0.2
    p.balance = 0.4
  },

  ERROR(p, t, m) {
    // A small shake of the head on arrival, then it shows you where.
    const shake = sin(t * 13) * exp(-t * 3.4) * m
    const breath = sin(t * 1.3) * m
    // The neck folds up until the head sits on the cabinet.
    p.neckY = -0.16 + 0.006 * breath
    p.neckZ = 0.03
    p.shiftZ = -0.08
    p.squash = -0.05
    p.turn = 0.14
    p.leanX = -0.03
    p.headX = 0.06
    p.headZ = 0.15 + 0.015 * breath
    p.headY = 0.16 * shake + 0.2 * smooth(sin(t * 0.9 - 0.4) * 3)
    p.worry = 1
    p.brow = 0.2
    p.iris = -0.24
    p.eyeOpen = 0.95
    p.rhx = -0.16; p.rhy = 1.02 + 0.008 * breath; p.rhz = 0.48
    p.lhx = 0.75; p.lhy = 1.05; p.lhz = 0.4
    p.lGrip = 1; p.rGrip = 0.9
    p.point = smooth(t / 0.5)
    p.follow = 0.1
    p.balance = 0.7
  },
}
