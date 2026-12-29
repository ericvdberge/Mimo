import type { H3Event } from 'h3'

/** Streams a turn as a line of JSON per event. */
export function streamTurn(event: H3Event, id: string) {
  const encoder = new TextEncoder()
  let leave: (() => void) | null = null
  let gone = false
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      leave = watchTurn(id, (item) => {
        if (gone) return
        if (item) return controller.enqueue(encoder.encode(`${JSON.stringify(item)}\n`))
        gone = true
        controller.close()
      }, isWaiting)
    },
    cancel: hangUp,
  })
  function hangUp() {
    gone = true
    leave?.()
  }
  if (!leave) throw createError({ statusCode: 404, statusMessage: 'That turn is not there anymore' })
  event.node.res.on('close', hangUp)
  setResponseHeaders(event, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
  return sendStream(event, readable)
}
