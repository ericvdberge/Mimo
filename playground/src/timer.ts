/** Seconden als klok, zoals 2:05. */
export function formatTime(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(whole / 60)}:${whole % 60}`
}

/** Hoe ver de thee is, van 0 (water) tot 1 (klaar). */
export function strength(elapsed: number, steep: number) {
  return Math.min(1, Math.max(0, elapsed / steep))
}

export interface Timer {
  /** Seconden die al voorbij waren voor de laatste keer Start. */
  before: number
  /** Tijdstip van de laatste keer Start, of null als hij stilstaat. */
  since: number | null
}

export const createTimer = (): Timer => ({ before: 0, since: null })

export const elapsed = (timer: Timer, now: number) =>
  timer.before + (timer.since === null ? 0 : (now - timer.since) / 1000)

export const start = (timer: Timer, now: number): Timer =>
  timer.since === null ? { ...timer, since: now } : timer

export const pause = (timer: Timer, now: number): Timer => ({ before: elapsed(timer, now), since: null })
