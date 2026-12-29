/** How many samples are looked at together, by the voice detector and here. A thirtieth of a second. */
export const WINDOW = 512
/** Decibels below your voice at which someone is too far from the microphone to be talking to Mimo. */
const FARTHER = 9
/** The same for as long as you go on. The end of a sentence is a lot softer than its beginning. */
const TRAILING = 12
/** The same while it has only this message to go by, and all it needs is a name. */
const UNKNOWN = 6
/** Windows in half a second, over which a voice is measured. */
const MOMENT = 16
/** Windows around your voice that are always kept, so no word loses its beginning or end. */
const EDGE = 10
/** Windows before the voice detector notices that someone talks. */
const LATE = 8
/** How much a message that is louder or softer than usual changes that. You move about, but one shout should not make Mimo deaf. */
const ADJUST = { louder: 0.5, softer: 0.25 }

/**
 * Tells your voice from those further away: a television, or a colleague on the
 * phone. All of them are speech, so it goes by how loud you are close to the
 * microphone. As long as it does not know that, it takes the loudest voice for yours.
 */
export class Nearby {
  /** For every window that is kept: how loud it was, and whether someone talked. */
  private readonly loud: number[] = []
  private readonly voiced: boolean[] = []
  /** The loudest moment of this message, and the window where you began. */
  private loudest = -Infinity
  private began = 0

  /** How loud you are in decibels, if that is known from an earlier time. */
  close: number | null

  constructor(close: number | null) {
    this.close = close
  }

  /** Takes in the next window. Returns whether someone close by is talking. */
  hear(window: Float32Array, voiced: boolean) {
    this.loud.push(decibels(window))
    if (voiced && !this.voiced.at(-1)) this.voiced.fill(true, -LATE)
    this.voiced.push(voiced)
    if (!voiced) return false
    const now = strength(this.loud.slice(-MOMENT))
    const talking = this.loudest > -Infinity
    if (now < this.bar(talking ? TRAILING : FARTHER)) return false
    if (!talking) this.began = this.loud.length - 1
    this.loudest = Math.max(this.loudest, now)
    return true
  }

  /** Silences voices further away in the sound that starts at a window. */
  only(samples: Float32Array, from: number) {
    const bar = this.bar(TRAILING)
    const near = this.loud.map((_, i) => this.voiced[i]! && i > this.began - MOMENT && strength(this.loud.slice(Math.max(0, i - 5), i + 6)) >= bar)
    for (let i = from; i < near.length; i++) {
      if (!this.voiced[i] || near.slice(Math.max(0, i - EDGE), i + EDGE + 1).includes(true)) continue
      samples.fill(0, (i - from) * WINDOW, (i - from + 1) * WINDOW)
    }
    return samples
  }

  /** The first windows are not needed any more. */
  forget(windows: number) {
    this.loud.splice(0, windows)
    this.voiced.splice(0, windows)
  }

  /** The message is over. Returns how loud it was, for `learn`. */
  finish() {
    const { loudest } = this
    this.loudest = -Infinity
    this.forget(this.loud.length)
    return loudest
  }

  /** Those were words from you, so this is how loud you are. */
  learn(loudest: number) {
    if (this.close === null) this.close = loudest
    else this.close += (loudest - this.close) * (loudest > this.close ? ADJUST.louder : ADJUST.softer)
  }

  /** Softer than this is not you. */
  private bar(farther: number) {
    return this.close === null ? this.loudest - UNKNOWN : this.close - farther
  }
}

const decibels = (window: Float32Array) => 10 * Math.log10(window.reduce((sum, v) => sum + v * v, 0) / window.length + 1e-12)

/** How loud a stretch is without its pauses, and without a single thump on the desk. */
const strength = (loud: number[]) => loud.toSorted((a, b) => a - b)[Math.floor((loud.length - 1) * 0.75)]!
