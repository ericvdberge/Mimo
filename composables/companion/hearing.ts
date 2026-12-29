/** With the microphone always open, not everything that is heard is meant for Mimo. */

const wordsIn = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** True for a bare “hm” or “uh”, and for nothing at all. */
export const isHum = (text: string) => wordsIn(text).every(word => /^(?:[ue]+h*m*|h+m+|m+h*m*|[ao]+h+)$/.test(word))

const YES = /^(?:(?:(?:yes|yeah|yep|sure|ok|okay|ja|jawel|oké|oke|prima)(?: |$))+(?:please|hoor|graag)?|(?:(?:yes|yeah|yep|sure|ok|okay|ja|jawel|oké|oke|prima) )*(?:go ahead|do it|run it|doe maar|ga je gang|is goed|dat is goed|dat mag))$/
const NO = /^(?:(?:(?:no|nope|nah|nee|neen)(?: |$))+(?:thanks|thank you|hoor|dank je|bedankt)?|(?:(?:no|nope|nah|nee|neen) )*(?:don t|don t do it|liever niet|niet doen|doe maar niet))$/

/** A plain yes or no, and nothing else. “No, use the other branch” is a message of its own. */
export function yesOrNo(text: string): 'yes' | 'no' | null {
  const words = wordsIn(text).join(' ')
  if (!words) return null
  return NO.test(words) ? 'no' : YES.test(words) ? 'yes' : null
}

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
