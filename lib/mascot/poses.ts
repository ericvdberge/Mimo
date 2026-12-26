import type { MascotState } from '~/types/mascot'

/**
 * A pose is a flat bag of numbers. States write one every frame; the engine
 * blends them by weight, so any state can flow into any other.
 *
 * Hands are positions in torso space (+x is screen right, +z is toward the user).
 * Angles are radians.
 */
export const POSE_KEYS = [
  'lift', 'shiftX', 'shiftZ', 'turn', 'leanX', 'leanZ', 'squash',
  'headX', 'headY', 'headZ',
  'lhx', 'lhy', 'lhz', 'rhx', 'rhy', 'rhz',
  'lPalm', 'rPalm', 'lElbow', 'rElbow',
  'lfy', 'lfz', 'rfy', 'rfz',
  'eyeOpen', 'eyeSmile', 'worry', 'gazeX', 'gazeY',
  'follow', 'float', 'craft', 'point',
] as const

export type PoseKey = (typeof POSE_KEYS)[number]
export type Pose = Record<PoseKey, number>

export const NEUTRAL: Readonly<Pose> = {
  lift: 0, shiftX: 0, shiftZ: 0, turn: 0, leanX: 0, leanZ: 0, squash: 0,
  headX: 0, headY: 0, headZ: 0,
  // Hands hang a little away from the hips.
  lhx: 0.385, lhy: 0.415, lhz: 0.1, rhx: -0.385, rhy: 0.415, rhz: 0.1,
  // Palm roll: 0 thumb forward, 1 palm up.
  lPalm: 0, rPalm: 0, lElbow: 1, rElbow: 1,
  lfy: 0, lfz: 0, rfy: 0, rfz: 0,
  eyeOpen: 1, eyeSmile: 0, worry: 0, gazeX: 0, gazeY: 0,
  // follow: attention on the pointer. float: hover amount. craft: the little forms it works on. point: gesture at the problem.
  follow: 1, float: 1, craft: 0, point: 0,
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
    p.leanZ = 0.022 * drift(t, 0.4) * m
    p.headZ = 0.045 * drift(t * 0.8, 2) * m
    p.headY = 0.07 * drift(t * 0.6, 5) * m
    p.headX = 0.02 * drift(t * 0.9, 1) * m
    p.lhy += 0.02 * sin(t * 1.25 - 0.7) * m
    p.rhy += 0.02 * sin(t * 1.25 - 1.0) * m
    p.lhx += 0.014 * drift(t, 3) * m
    p.rhx += 0.014 * drift(t, 7) * m
    p.lfz = 0.02 * sin(t * 0.9) * m
    p.rfz = 0.02 * sin(t * 0.9 + 1.7) * m
    // Every so often it swings its feet.
    const kick = pulse(t % 11, 6.5, 1.1) * m
    p.lfz += 0.07 * kick
    p.rfz -= 0.045 * kick
  },

  LISTENING(p, t, m) {
    const nod = (pulse(t % 3.4, 1.5, 0.5) + 0.7 * pulse(t % 3.4, 2.05, 0.45)) * m
    p.leanX = 0.1
    p.shiftZ = 0.08
    p.headZ = -0.17 + 0.03 * sin(t * 1.4) * m
    p.headX = 0.03 + 0.085 * nod
    p.headY = 0.06
    p.leanZ = 0.02 * sin(t * 1.4) * m
    // Hands folded in front, paying attention.
    p.lhx = 0.068; p.lhy = 0.66 + 0.01 * sin(t * 1.4) * m; p.lhz = 0.355
    p.rhx = -0.068; p.rhy = 0.65 + 0.01 * sin(t * 1.4) * m; p.rhz = 0.355
    p.lElbow = 1.4; p.rElbow = 1.4
    p.eyeOpen = 1.1
    p.follow = 0.5
    p.float = 0.8
  },

  THINKING(p, t, m) {
    const sway = sin(t * 0.95) * m
    p.headZ = 0.17 + 0.04 * sway
    p.headY = -0.16 + 0.08 * drift(t, 1) * m
    p.headX = -0.1
    p.leanZ = 0.035 * sway
    p.turn = -0.1
    // One hand to the chin, tapping; the other folded across.
    const tap = max(0, sin(t * 5.2)) * smooth(sin(t * 0.8) * 2) * m
    p.rhx = -0.115; p.rhy = 0.815 + 0.014 * tap; p.rhz = 0.47 + 0.012 * tap
    p.lhx = -0.03; p.lhy = 0.575 + 0.012 * sway; p.lhz = 0.33
    p.rElbow = 1.2; p.lElbow = 1.2
    p.gazeX = -0.07 + 0.03 * drift(t * 1.4, 4) * m
    p.gazeY = 0.085 + 0.01 * drift(t, 6) * m
    p.lift = 0.02 * sin(t * 1.9) * m
    p.eyeOpen = 0.96
    p.follow = 0
    p.lfz = 0.03 * sway; p.rfz = -0.03 * sway
  },

  WORKING(p, t, m) {
    const beat = t * 4.1
    const lookUp = smooth(sin(t * 0.55 - 1.2) * 4 - 2.6)
    p.leanX = 0.075 + 0.015 * sin(beat) * m
    p.headX = 0.17 - 0.2 * lookUp + 0.025 * sin(beat) * m
    p.headY = 0.14 * sin(t * 1.15) * m
    p.headZ = 0.055 * sin(t * 0.9) * m
    p.leanZ = 0.035 * sin(beat / 2) * m
    p.lift = 0.02 * Math.abs(sin(beat / 2)) * m
    p.squash = 0.018 * sin(beat) * m
    // Hands circle the little forms, turning and placing them.
    p.lhx = 0.235 + 0.05 * cos(beat) * m; p.lhy = 0.665 + 0.065 * sin(beat) * m; p.lhz = 0.42 + 0.045 * sin(beat + 0.8) * m
    p.rhx = -0.235 - 0.05 * cos(beat + PI) * m; p.rhy = 0.665 + 0.065 * sin(beat + PI) * m; p.rhz = 0.42 + 0.045 * sin(beat + PI + 0.8) * m
    p.lPalm = 0.6; p.rPalm = 0.6
    p.gazeY = -0.05 + 0.08 * lookUp
    p.follow = 0
    p.craft = 1
    p.lfz = 0.045 * sin(beat / 2) * m; p.rfz = -0.045 * sin(beat / 2) * m
  },

  PRESENTING(p, t, m, offer) {
    const sway = sin(t * 1.15) * m
    const mix = (from: number, to: number) => from + (to - from) * offer
    p.turn = 0.36 * offer
    p.leanZ = -0.03 * offer + 0.012 * sway
    p.leanX = 0.03
    // Looks at the user, then invites them to look over.
    const glance = smooth(sin(t * 0.8 + 0.5) * 3 - 0.6) * offer
    p.headY = -0.24 * offer + 0.42 * glance
    p.headZ = -0.045 * offer + 0.02 * sway
    p.lhx = mix(p.lhx, 0.52); p.lhy = mix(p.lhy, 0.8) + 0.014 * sway; p.lhz = mix(p.lhz, 0.24)
    p.rhx = mix(p.rhx, 0.1); p.rhy = mix(p.rhy, 0.63) + 0.014 * sway; p.rhz = mix(p.rhz, 0.43)
    p.lPalm = offer; p.rPalm = offer
    p.gazeX = 0.06 * glance
    p.follow = 0.35
    p.float = 0.85
  },

  SUCCESS(p, t, m) {
    // Crouch, hop, land, and a smaller second hop.
    const crouch = pulse(t, 0, 0.26)
    const hop = pulse(t, 0.2, 0.55) + 0.45 * pulse(t, 0.86, 0.42)
    const land = pulse(t, 0.72, 0.2) + 0.5 * pulse(t, 1.24, 0.18)
    p.lift = 0.3 * hop * m
    p.squash = (-0.09 * crouch - 0.08 * land + 0.06 * hop) * m
    const wave = sin(t * 9) * exp(-t * 0.9) * m
    const up = smooth(t / 0.25) * (1 - 0.35 * smooth((t - 1.35) / 0.7))
    p.lhx = 0.375 + 0.21 * up; p.lhy = 0.43 + (0.6 + 0.05 * wave) * up; p.lhz = 0.09 + 0.16 * up
    p.rhx = -0.375 - 0.21 * up; p.rhy = 0.43 + (0.6 - 0.05 * wave) * up; p.rhz = 0.09 + 0.16 * up
    p.lElbow = -0.5; p.rElbow = -0.5
    p.headZ = 0.09 * sin(t * 6.5) * exp(-t * 1.1) * m
    p.headX = -0.1 * up
    p.leanZ = 0.05 * sin(t * 6.5 + 0.6) * exp(-t * 1.1) * m
    p.eyeSmile = 1
    p.lfz = 0.09 * hop * m; p.rfz = -0.05 * hop * m
    p.lfy = 0.05 * hop * m; p.rfy = 0.03 * hop * m
    p.follow = 0.2
  },

  ERROR(p, t, m) {
    // A small shake of the head on arrival, then it shows you where.
    const shake = sin(t * 13) * exp(-t * 3.4) * m
    const breath = sin(t * 1.3) * m
    p.squash = -0.022
    p.turn = 0.16
    p.leanX = 0.05
    p.headX = 0.09
    p.headZ = 0.1 + 0.015 * breath
    p.headY = 0.12 * shake + 0.14 * smooth(sin(t * 0.9 - 0.4) * 3)
    p.worry = 1
    p.eyeOpen = 0.9
    p.rhx = -0.05; p.rhy = 0.7 + 0.008 * breath; p.rhz = 0.36
    p.lhx = 0.46; p.lhy = 0.72; p.lhz = 0.32
    p.rElbow = 1.3
    p.point = smooth(t / 0.5)
    p.follow = 0.1
    p.float = 0.55
  },
}
