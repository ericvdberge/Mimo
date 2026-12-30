import { z } from 'zod'
import { ENDINGS } from '#shared/review'

/** One request from the page. */
export const Turn = z.object({
  /** Chosen by the page, so it can find this turn again. */
  id: z.string().uuid(),
  text: z.string().max(20_000),
  /** Two letters. Used for Mimo's own lines; Claude follows the language it is spoken to in. */
  language: z.string().regex(/^[a-z]{2}$/).default('en'),
  spoken: z.boolean().default(false),
  /** Which project it is about, by id. */
  project: z.string(),
  /** Continues an earlier conversation. */
  session: z.string().uuid().optional(),
  attachments: z.array(z.object({ name: z.string(), type: z.string(), data: z.string().base64() })).max(8).default([]),
  /** A comment on the changes, with everything said about it so far. */
  comment: z.object({
    id: z.string(),
    file: z.string(),
    line: z.number().int(),
    removed: z.boolean().default(false),
    code: z.string().optional(),
    now: z.string().optional(),
    messages: z.array(z.object({ by: z.enum(['you', 'mimo']), text: z.string() })).min(1),
    /** The files in the diff it was placed on. */
    files: z.array(z.string()),
    /** Set when it is about changes you are going through together. */
    part: z.object({ walk: z.string(), id: z.number().int() }).optional(),
  }).optional(),
  /** They are done with a review. What is still open goes along. */
  finish: z.object({
    walk: z.string(),
    ending: z.enum(ENDINGS),
    comments: z.array(z.object({
      id: z.string(),
      file: z.string(),
      line: z.number().int(),
      removed: z.boolean().default(false),
      code: z.string().optional(),
      above: z.string().optional(),
      text: z.string().min(1).max(10_000),
    })).max(200),
  }).optional(),
})
export type Turn = z.infer<typeof Turn>
