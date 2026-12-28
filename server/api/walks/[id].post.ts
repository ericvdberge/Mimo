import { z } from 'zod'

const Body = z.object({
  comments: z.array(z.object({
    file: z.string(),
    line: z.number().int(),
    removed: z.boolean().default(false),
    code: z.string().optional(),
    above: z.string().optional(),
    text: z.string().min(1).max(10_000),
  })).min(1).max(100),
})

/** Puts what is still open on GitHub, as a review only you can see until you submit it there. */
export default defineEventHandler(async (event) => {
  const walk = findWalk(getRouterParam(event, 'id')!)
  if (!walk?.pull?.github) throw createError({ statusCode: 404, statusMessage: 'There is no pull request to send this to' })
  const { comments } = await readValidatedBody(event, Body.parse)
  try {
    return { url: await draftReview(walk.project, walk.pull, comments) }
  } catch (error) {
    throw createError({ statusCode: 502, statusMessage: 'GitHub did not accept it', message: error instanceof Error ? error.message : String(error) })
  }
})
