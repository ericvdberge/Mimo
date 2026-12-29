import { z } from 'zod'
import { ENDINGS } from '#shared/review'

const Body = z.object({
  ending: z.enum(ENDINGS),
  /** What it says when there is nothing else to say. */
  note: z.string().min(1).max(200),
  comments: z.array(z.object({
    file: z.string(),
    line: z.number().int(),
    removed: z.boolean().default(false),
    code: z.string().optional(),
    above: z.string().optional(),
    text: z.string().min(1).max(10_000),
  })).max(100),
}).refine(({ ending, comments }) => ending !== 'draft' || comments.length > 0, 'A draft needs comments')

/** Ends a review: approved, waiting for the author, or as a draft. What is still open goes along. */
export default defineEventHandler(async (event) => {
  const walk = findWalk(getRouterParam(event, 'id')!)
  if (!walk?.pull?.canSend) throw createError({ statusCode: 404, statusMessage: 'There is no pull request to send this to' })
  const { ending, comments, note } = await readValidatedBody(event, Body.parse)
  let placed = 0
  try {
    return { url: await finishReview(walk.project, walk.pull, ending, comments, note, () => { placed++ }) }
  } catch (error) {
    throw createError({
      statusCode: 502,
      statusMessage: 'The review was not accepted',
      message: error instanceof Error ? error.message : String(error),
      data: { placed, moved: error instanceof MovedOn },
    })
  }
})
