import { z } from 'zod'
import { addProject } from '../../lib/projects'

const Body = z.object({ path: z.string().min(1).max(4096) })

/** Opens a folder as a project. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  return addProject((await readValidatedBody(event, Body.parse)).path)
})
