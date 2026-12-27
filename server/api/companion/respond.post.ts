import type { CompanionEvent } from '~/services/companion/types'
import { runTurn, Turn } from '../../lib/agent'
import { findProject } from '../../lib/projects'

/** Streams one turn as a line of JSON per event. Hanging up stops the work. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  const turn = await readValidatedBody(event, Turn.parse)
  const project = findProject(turn.project)
  if (!project) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })

  const hangUp = new AbortController()
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const encoder = new TextEncoder()
  const emit = (item: CompanionEvent) => void writer.write(encoder.encode(`${JSON.stringify(item)}\n`)).catch(() => hangUp.abort())
  event.node.res.on('close', () => hangUp.abort())

  runTurn(turn, project, emit, hangUp.signal)
    .catch((error) => {
      if (hangUp.signal.aborted) return
      console.error(error)
      emit({ type: 'failed' })
    })
    .finally(() => writer.close().catch(() => {}))

  setResponseHeaders(event, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
  return sendStream(event, readable)
})
