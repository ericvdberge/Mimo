import { z } from 'zod'
import { ANSWERS } from '#shared/companion'

const Body = z.object({ answer: z.enum(ANSWERS) })

/** Takes the answer to something Mimo asked. The turn that asked it goes on from there. */
export default defineEventHandler(async (event) => {
  const { answer } = await readValidatedBody(event, Body.parse)
  answerQuestion(getRouterParam(event, 'id')!, answer)
  return sendNoContent(event)
})
