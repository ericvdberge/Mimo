import { z } from 'zod'
import { defineTool } from './tool'

export const reviewFinished = defineTool({
  name: 'review_finished',
  description: 'Tells them how finishing the review went. Look the pull request up again first: this is what they go by.',
  doing: { en: 'Finishing the review', nl: 'De review afronden' },
  input: {
    done: z.boolean().describe('True only if you saw their verdict on the pull request, and every comment.'),
    seen: z.string().min(1).describe('What you saw on the pull request when you looked it up again, or why you could not.'),
    comments: z.array(z.number().int().min(1)).default([]).describe('The numbers of the comments that are on the pull request now, also when the rest did not work.'),
    link: z.url({ protocol: /^https?$/ }).optional().describe('Where they can see it.'),
    reply: z.string().max(280).describe('How it went, in one or two plain sentences in their language. If it did not work: what is in the way, and what they can do.'),
  },
  async run({ done, comments, link, reply }, { finishing, emit, log }) {
    if (!finishing) throw new Error('No review is being finished. Start with finish_review.')
    const missing = finishing.comments.flatMap((_, i) => (comments.includes(i + 1) ? [] : [i + 1]))
    if (done && missing.length) throw new Error(`Not everything is there yet: comment ${missing.join(', ')}. Put it there, or answer with done set to false.`)
    const { walk, ending } = finishing
    emit({ type: 'finished', walk, ending, done, text: reply, link, comments: finishing.comments.filter((_, i) => !missing.includes(i + 1)).map(({ id }) => id) })
    if (done) log({ en: 'Finished the review', nl: 'De review afgerond' })
    return 'They can see it next to the review. Say in one short sentence how it went.'
  },
})
