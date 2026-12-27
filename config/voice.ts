/** How Mimo listens and sounds. */
export const VOICE = {
  /** One of the ten voices in the model. 0 to 4 are higher, 5 to 9 lower. */
  speaker: 0,
  /** Plays back a little faster than recorded, which makes the voice as small as its owner. */
  pitch: 1.1,
  /** Speaking rate before the pitch is raised. */
  speed: 0.98,
  /** More steps sound better and take longer. */
  steps: 8,

  /** What the recognizer expects, in hertz. */
  sampleRate: 16_000,
  /** Seconds of quiet that mean you have finished talking. */
  pause: 0.9,
  /** Seconds to wait for a first word. */
  patience: 8,
  /** Longest single message, in seconds. */
  longest: 60,
}
