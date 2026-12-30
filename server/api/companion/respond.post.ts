import { phrasesFor } from '#shared/phrases'
import { runTurn } from '../../agents/run'
import { Turn } from '../../agents/turn'
import { beingSetUp, findPlace, isDesk, note } from '../../orchestrator/desks'

/** Starts a turn and streams it. The turn goes on when the page is gone, until it is stopped or nobody comes back. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  const turn = await readValidatedBody(event, Turn.parse)
  const project = findPlace(turn.project)
  if (!project) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })
  openTurn(turn.id, async (emit, signal, takesLong) => {
    if (!isDesk(turn.project)) return runTurn(turn, project, emit, signal, takesLong)
    // It works in a copy, so it is in nobody's way when it goes on for a while without them.
    takesLong()
    const setUp = beingSetUp(turn.project)
    if (setUp) emit({ type: 'activity', text: phrasesFor(turn.language).doing.copy() })
    await setUp
    if (signal.aborted) return
    await runTurn(turn, project, (event) => {
      if (event.type === 'session') note(turn.project, { session: event.id })
      emit(event)
    }, signal, takesLong)
  })
  if (isDesk(turn.project)) note(turn.project, { turn: turn.id })
  return streamTurn(event, turn.id)
})
