import type { CompanionEvent } from '#shared/companion'

/**
 * A turn goes on without the page that asked for it, so a reload does not throw
 * away what Mimo was doing. The page can come back to it, and hears what it missed.
 */
interface OpenTurn {
  events: CompanionEvent[]
  viewers: Set<(event: CompanionEvent | null) => void>
  stop: AbortController
  over: boolean
  /** How long it goes on with nobody there. */
  patience: number
  leaving?: ReturnType<typeof setTimeout>
}

/** Long enough for a reload. Someone who closed the page does not want Mimo to go on changing things. */
const RELOAD = 60_000
/** For a review, which takes a while and only reads. This is also how long a finished turn can be picked up. */
const REVIEW = 30 * 60_000

const turns = new Map<string, OpenTurn>()

export function openTurn(id: string, work: (emit: (event: CompanionEvent) => void, signal: AbortSignal, takesLong: () => void) => Promise<void>) {
  const turn: OpenTurn = { events: [], viewers: new Set(), stop: new AbortController(), over: false, patience: RELOAD }
  turns.set(id, turn)
  const emit = (event: CompanionEvent) => {
    if (turn.stop.signal.aborted) return
    turn.events.push(event)
    for (const viewer of turn.viewers) viewer(event)
  }
  leave(turn)
  void work(emit, turn.stop.signal, () => { turn.patience = REVIEW })
    .catch((error) => {
      if (turn.stop.signal.aborted) return
      console.error(error)
      emit({ type: 'failed' })
    })
    .finally(() => {
      turn.over = true
      clearTimeout(turn.leaving)
      for (const viewer of turn.viewers) viewer(null)
      setTimeout(() => turns.delete(id), REVIEW).unref()
    })
}

/** Starts counting down once nobody is there. */
function leave(turn: OpenTurn) {
  clearTimeout(turn.leaving)
  if (turn.over || turn.viewers.size) return
  turn.leaving = setTimeout(() => turn.stop.abort(), turn.patience)
  turn.leaving.unref()
}

/** Tells `viewer` what happened so far and everything after that, and `null` at the end. Returns null if there is no such turn. */
export function watchTurn(id: string, viewer: (event: CompanionEvent | null) => void, isOpen: (question: string) => boolean) {
  const turn = turns.get(id)
  if (!turn) return null
  for (const event of whatMatters(turn.events, isOpen)) viewer(event)
  if (turn.over) {
    viewer(null)
    return () => {}
  }
  turn.viewers.add(viewer)
  clearTimeout(turn.leaving)
  return () => {
    turn.viewers.delete(viewer)
    leave(turn)
  }
}

/** Whether a page can still hear how a turn went. */
export const isKept = (id: string) => turns.has(id)
export const stopTurn = (id: string) => turns.get(id)?.stop.abort()
export function stopTurns() {
  for (const turn of turns.values()) turn.stop.abort()
}

/** Nobody wants to see every step again: only what was handed over, and how things are now. */
export function whatMatters(events: CompanionEvent[], isOpen: (question: string) => boolean) {
  // Every panel has a last version of its own.
  const kind = (event: CompanionEvent) => (event.type === 'update' ? event.artifact.id : event.type)
  const last = new Map(events.map((event, i) => [kind(event), i]))
  return events.filter((event, i) => {
    if (event.type === 'ask') return isOpen(event.question.id)
    return ['state', 'say', 'activity', 'session', 'update'].includes(event.type) ? last.get(kind(event)) === i : true
  })
}
