import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { mediaFile } from '../../lib/media'

/** Serves what the companion made. Films need ranges, or the player cannot jump around in them. */
export default defineEventHandler(async (event) => {
  const file = mediaFile(getRouterParam(event, 'id') ?? '')
  if (!file) throw createError({ statusCode: 404, statusMessage: 'Not here any more' })
  const { size } = await stat(file.path)
  setResponseHeaders(event, { 'content-type': file.type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400' })

  const range = getRequestHeader(event, 'range')?.match(/^bytes=(\d*)-(\d*)$/)
  if (!range || (!range[1] && !range[2])) {
    setResponseHeader(event, 'content-length', size)
    return sendStream(event, createReadStream(file.path))
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start > end) {
    setResponseHeader(event, 'content-range', `bytes */${size}`)
    throw createError({ statusCode: 416 })
  }
  setResponseStatus(event, 206)
  setResponseHeaders(event, { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
  return sendStream(event, createReadStream(file.path, { start, end }))
})
