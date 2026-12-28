import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

/** The model that recognizes hands, for the worker in the browser. */
export default defineEventHandler(async (event) => {
  if (!gesturesInstalled()) throw createError({ statusCode: 404, statusMessage: 'Run `npm run setup gestures` first' })
  const { size } = await stat(handModel)
  setResponseHeaders(event, { 'content-type': 'application/octet-stream', 'content-length': size, 'cache-control': 'private, max-age=86400' })
  return sendStream(event, createReadStream(handModel))
})
