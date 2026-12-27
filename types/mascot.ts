export const MASCOT_STATES = [
  'IDLE',
  'LISTENING',
  'THINKING',
  'WORKING',
  'PRESENTING',
  'SUCCESS',
  'ERROR',
] as const

export type MascotState = (typeof MASCOT_STATES)[number]

/** How far the user wants motion reduced. `system` follows prefers-reduced-motion. */
export type MotionPreference = 'system' | 'full' | 'reduced'

export interface StateMotion {
  /** Seconds to blend from whatever came before into this state. */
  enter: number
  /** Speed multiplier for the state's own loop. */
  pace: number
  /** Transient states hand over to the resting state after this many seconds. */
  returnAfter?: number
}

export interface MascotMotionConfig {
  /** Global speed. 1 is natural; the settings panel drives this at runtime. */
  tempo: number
  states: Record<MascotState, StateMotion>
  /** How far it rolls back and forth to stay upright on its one wheel. */
  balance: { amplitude: number; pace: number }
  breath: { amplitude: number; pace: number }
  blink: { minGap: number; maxGap: number; duration: number; doubleChance: number }
  /** How strongly the head and eyes follow the pointer. */
  attention: { headYaw: number; headPitch: number; gaze: number }
  /** Follow-through on the limbs. Lower frequency is looser, lower damping is bouncier. */
  springs: Record<'hands' | 'head' | 'body' | 'place', { frequency: number; damping: number }>
}
