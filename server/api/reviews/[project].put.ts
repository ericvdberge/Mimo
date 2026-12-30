import { z } from 'zod'
import { ENDINGS, type Progress } from '#shared/review'
import { findPlace } from '../../orchestrator/desks'

const Body = z.object({
  walk: z.string().uuid(),
  progress: z.object({
    seen: z.array(z.number().int()),
    fresh: z.record(z.string(), z.array(z.string())),
    shown: z.boolean(),
    sent: z.string().optional(),
    ending: z.enum(ENDINGS).optional(),
    session: z.string().uuid().optional(),
    comments: z.array(z.looseObject({ id: z.string(), file: z.string(), line: z.number().int(), status: z.enum(['open', 'queued', 'working', 'fixed']), messages: z.array(z.object({ by: z.enum(['you', 'mimo']), text: z.string() })) })),
  }),
})

/** Saves how far someone is with a review: what they have seen, and every comment. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'project')!
  if (!findPlace(id)) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })
  const { walk, progress } = await readValidatedBody(event, Body.parse)
  saveProgress(id, walk, progress as Progress)
  return sendNoContent(event)
})
