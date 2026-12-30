import { z } from 'zod'
import { refresh } from '../utils/walks'
import { defineTool } from './tool'

export const answerComment = defineTool({
  name: 'answer_comment',
  description: 'Answers the comment you were given. The answer appears next to the comment, and the changes they are looking at are brought up to date.',
  doing: { en: 'Answering your comment', nl: 'Je opmerking beantwoorden' },
  input: {
    reply: z.string().max(280).describe('What you did about it, or your answer. One or two plain sentences, in the language of the comment.'),
    fixed: z.boolean().describe('True if you changed the project because of it. False for an answer, a question back, or something you could not or would not do. It then stays open.'),
  },
  async run({ reply, fixed }, { project, comment, walk, live, emit, log }) {
    if (!comment) return 'You were not given a comment, so there is nothing to answer. Just say it.'
    const { patch } = await project.changes()
    if (fixed && walk && !live) throw new Error('These changes are not in the project folder, so nothing in them can be fixed here. Answer with fixed set to false.')
    // Another comment may have changed the project in the meantime, so something has to be done for this one too.
    if (fixed && (!comment.touched.size || patch === comment.before)) {
      throw new Error('Nothing in the project has changed since you got this comment, so it is not fixed. Make the change first, or answer with fixed set to false.')
    }
    const parts = walk && live && comment.part ? await refresh(walk, comment.part.id) : undefined
    // Their diff may have been about a few files only. It stays that way, with whatever this took.
    const changes = !comment.part && comment.files.length ? await project.changes([...comment.files, ...comment.touched]) : undefined
    emit({ type: 'comment', id: comment.id, text: reply, fixed, changes, parts })
    log(fixed ? { en: 'Fixed your comment', nl: 'Je opmerking opgelost' } : { en: 'Answered your comment', nl: 'Je opmerking beantwoord' }, comment.file)
    return 'Your answer is next to the comment.'
  },
})
