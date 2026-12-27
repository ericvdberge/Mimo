import { phrasesFor } from '~/utils/phrases'

/** The language of the browser, the same on the server so nothing changes on load. */
export function useLanguage() {
  return useState('language', () => {
    const preferred = import.meta.server ? useRequestHeaders(['accept-language'])['accept-language'] : navigator.language
    const code = (preferred ?? 'en').slice(0, 2).toLowerCase()
    return /^[a-z]{2}$/.test(code) ? code : 'en'
  })
}

/** Mimo's own lines, in that language. */
export function usePhrases() {
  const language = useLanguage()
  return computed(() => phrasesFor(language.value))
}
