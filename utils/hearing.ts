/** With the microphone always open, not everything that is heard is meant for Mimo. */

const wordsIn = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** True for a bare “hm” or “uh”, and for nothing at all. */
export const isHum = (text: string) => wordsIn(text).every(word => /^(?:[ue]+h*m*|h+m+|m+h*m*|[ao]+h+)$/.test(word))

/**
 * True when the words are Mimo's own, back in through the microphone. Browsers filter
 * the speakers out, but not perfectly, and Mimo should never answer itself. A misheard
 * word here and there does not make it someone else.
 */
export function isEcho(heard: string, said: string) {
  const own = new Set(wordsIn(said))
  const words = wordsIn(heard)
  return words.filter(word => own.has(word)).length >= words.length * 0.7
}
