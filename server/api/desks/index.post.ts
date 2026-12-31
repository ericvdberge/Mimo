import { z } from 'zod'
import { openDesk } from '../../orchestrator/desks'

const Body = z.object({ project: z.string(), title: z.string().trim().min(1).max(80) })

/** Starts a job with a Mimo of its own, in its own copy of the project. */
export default defineEventHandler(async (event) => {
  if (useRuntimeConfig().companion !== 'claude') throw createError({ statusCode: 503, statusMessage: 'No companion is connected' })
  const { project, title } = await readValidatedBody(event, Body.parse)
  return openDesk(project, title)
})
