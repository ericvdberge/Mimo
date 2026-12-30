import { runTurn } from '../../agents/run'
import { Turn } from '../../agents/turn'

/** Starts a turn and streams it. The turn goes on when the page is gone, until it is stopped or nobody comes back. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  const turn = await readValidatedBody(event, Turn.parse)
  const project = findProject(turn.project)
  if (!project) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })
  openTurn(turn.id, (emit, signal, takesLong) => runTurn(turn, project, emit, signal, takesLong))
  return streamTurn(event, turn.id)
})
