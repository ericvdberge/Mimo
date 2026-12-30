import { z } from 'zod'
import { ENDINGS, outgoing } from '#shared/review'
import { aboutFinishing } from '../utils/finishing'
import { findWalk, lastWalk, placeComments } from '../utils/walks'
import { defineTool } from './tool'

export const finishReview = defineTool({
  name: 'finish_review',
  description: 'Gets what goes along when they want to finish the review you did together: what they reviewed, and what is still open. Only when they asked for it in their own words.',
  doing: { en: 'Finishing the review', nl: 'De review afronden' },
  input: {
    ending: z.enum(ENDINGS).describe('approve, or wait when it is up to the author now.'),
  },
  async run({ ending }, job) {
    const saved = lastWalk(job.project, job.projectId)
    const open = saved && findWalk(saved.walk.id)
    if (!open) throw new Error('There is no review here that can be finished.')
    job.takesLong()
    job.finishing = { walk: open.walk.id, ending, name: open.name, pull: open.pull, head: open.head, comments: await placeComments(open, outgoing(saved!.progress?.comments ?? [])) }
    return aboutFinishing(job.finishing)
  },
})
