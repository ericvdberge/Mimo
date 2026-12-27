import { z } from 'zod'
import { listFolders } from '../../lib/projects'

const Query = z.object({ path: z.string().min(1).max(4096).default('~') })

/** Looks around on this machine, to pick a folder to work in. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  return listFolders((await getValidatedQuery(event, Query.parse)).path)
})
