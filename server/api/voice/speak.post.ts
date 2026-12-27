import { z } from 'zod'
import { speak, voiceInstalled } from '../../lib/voice'

const Body = z.object({ text: z.string().trim().min(1).max(800), language: z.string().regex(/^[a-z]{2}$/) })

export default defineEventHandler(async (event) => {
  if (!voiceInstalled()) throw createError({ statusCode: 503, statusMessage: 'Voice is not installed' })
  const { text, language } = await readValidatedBody(event, Body.parse)
  setResponseHeader(event, 'content-type', 'audio/wav')
  return speak(text, language)
})
