import { isLocal } from '../lib/local'

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  if (!isLocal(getRequestHeader(event, 'host'), getRequestHeader(event, 'origin'))) {
    throw createError({ statusCode: 403, statusMessage: 'This companion only talks to its own machine' })
  }
})
