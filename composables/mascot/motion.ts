import type { MascotMotionConfig } from '#shared/mascot'

/**
 * Every mascot timing lives here. Durations are in seconds, `pace` is a
 * multiplier on the loop clock, spring `frequency` is in Hz.
 */
export const MASCOT_MOTION: MascotMotionConfig = {
  tempo: 1,
  states: {
    IDLE: { enter: 0.6, pace: 1 },
    LISTENING: { enter: 0.4, pace: 1 },
    THINKING: { enter: 0.45, pace: 1 },
    WORKING: { enter: 0.4, pace: 1 },
    PRESENTING: { enter: 0.35, pace: 1 },
    SUCCESS: { enter: 0.22, pace: 1, returnAfter: 2.3 },
    ERROR: { enter: 0.45, pace: 1 },
  },
  balance: { amplitude: 0.045, pace: 1.35 },
  breath: { amplitude: 0.006, pace: 1.9 },
  blink: { minGap: 2.2, maxGap: 5.6, duration: 0.17, doubleChance: 0.18 },
  attention: { headYaw: 0.38, headPitch: 0.24, gaze: 0.17 },
  springs: {
    hands: { frequency: 2.6, damping: 0.62 },
    head: { frequency: 2.1, damping: 0.66 },
    body: { frequency: 1.9, damping: 0.74 },
    place: { frequency: 1.4, damping: 0.86 },
  },
}

/** Beats of the artifact presentation, in seconds. */
export const PRESENTATION_TIMING = {
  reach: 0.38,
  open: 0.34,
  rummage: 0.4,
  pull: 0.4,
  lift: 0.5,
  beat: 0.3,
  offer: 0.42,
  expand: 0.85,
  dismiss: 0.46,
  relayout: 0.5,
  back: 0.55,
  reduced: 0.2,
}

/** How much faster than those beats the performance is played. They are easier to tune against each other at full length. */
export const SHOW_PACE = 1.6

export type PresentationTiming = typeof PRESENTATION_TIMING
