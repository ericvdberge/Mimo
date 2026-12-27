/**
 * How loud things are right now, 0 to 1. Read once per frame by the stage.
 * Plain numbers on purpose: this changes far too often for Vue.
 */
export const levels = {
  /** You, through the microphone. */
  heard: () => 0,
  /** Mimo, through the speakers. */
  spoken: () => 0,
}
const silent = () => 0
export const mute = (which: keyof typeof levels) => { levels[which] = silent }
