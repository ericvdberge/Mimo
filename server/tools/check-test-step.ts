import { z } from 'zod'
import { clip } from '../utils/division'
import { showPlan, stepOf } from '../utils/test-plan'
import { defineTool } from './tool'

export const checkTestStep = defineTool({
  name: 'check_test_step',
  description: 'Gives a step of your test plan its result, right after you did it. They see it at once. You can call use_browser for the next step together with this.',
  doing: { en: 'Checking what came of it', nl: 'Kijken wat eruit kwam' },
  input: {
    step: z.number().int().min(1).describe('The number of the step.'),
    result: z.enum(['passed', 'failed', 'skipped']).describe('Passed only if you saw what you expected. Skipped if you could not try it, such as when an earlier step failed.'),
    seen: z.string().min(1).describe('What you saw, or why you skipped it, in one short plain sentence in their language. At most 140 characters.'),
  },
  async run({ step: number, result, seen }, job) {
    const { plan, step } = stepOf(job, number)
    const tried = plan.tried.get(number)
    // The panel only says what really happened.
    if (result !== 'skipped' && !tried) throw new Error(`You have not done step ${number} yet. Do it with use_browser, with test set to ${number}.`)
    if (result === 'passed' && !tried?.seen) throw new Error(`You have not seen the page after step ${number}, or the last thing you did there went wrong. Look with use_browser first, with test set to ${number}.`)
    if (step.status === 'running' && tried) step.ms = Date.now() - tried.began
    const words = clip(seen, 200)
    Object.assign(step, { status: result, error: result === 'failed' ? words : undefined, note: result === 'failed' ? undefined : words })
    showPlan(job, plan)

    const left = plan.steps.flatMap(({ status }, i) => (status === 'waiting' || status === 'running' ? [i + 1] : []))
    if (left.length) return `They see it. Still to do: ${left.join(', ')}.`
    const count = (status: string) => plan.steps.filter(step => step.status === status).length
    const [passed, failed, skipped] = [count('passed'), count('failed'), count('skipped')]
    if (failed) job.emit({ type: 'state', state: 'ERROR' })
    else if (!skipped) job.emit({ type: 'state', state: 'SUCCESS' })
    job.log({ en: 'Tested in the browser', nl: 'In de browser getest' }, job.phrases.tally(passed, failed))
    return `That was the last one: ${passed} passed, ${failed} failed, ${skipped} skipped. They see all of it, so only say what matters most.`
  },
})
