import type { Mood } from '#shared/desk'
import type { Desk } from '~/composables/useWorkspaceStore'

/** All the Mimos next to each other, and how it goes with each. */
export function useDesks() {
  const workspace = useWorkspaceStore()
  const phrases = usePhrases()
  const { goTo, showAll, nextColor, begin, answer } = useCompanion()

  function moodOf(desk: Desk): Mood {
    if (desk.questions.length) return 'asks'
    if (desk.busy) return 'works'
    if (desk.news === 'failed') return 'failed'
    if (desk.toShow.length) return 'shows'
    return desk.news ?? 'rest'
  }

  const nameOf = (desk: Desk) => phrases.value.colors[desk.color]
  /** Green has no job of its own, so it goes by the last thing you asked. */
  const titleFor = (desk: Desk) => desk.title || desk.messages.findLast(({ role }) => role === 'user')?.text || phrases.value.ui.ownFolder

  return { desks: computed(() => workspace.desks), moodOf, nameOf, titleFor, goTo, showAll, nextColor, begin, answer }
}
