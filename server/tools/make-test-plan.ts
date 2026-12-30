import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { TestCase } from '#shared/artifact'
import { clip } from '../utils/division'
import { showPlan } from '../utils/test-plan'
import { defineTool, Title } from './tool'

export const makeTestPlan = defineTool({
  name: 'make_test_plan',
  description: 'Hands over a plan of what you are going to test in the browser. They see every step, and watch it being done. After this, do the steps one at a time with use_browser, and give each its result with check_test_step.',
  doing: { en: 'Making a test plan', nl: 'Een testplan maken' },
  input: {
    title: Title,
    steps: z.array(z.object({
      // Too long is shortened, not refused.
      name: z.string().min(1).describe('What you do, the way a person would say it. In their language, at most 70 characters.'),
      expect: z.string().min(1).describe('What should happen then, so that you can see whether it works. In their language, at most 120 characters.'),
    })).min(1).describe('In the order you do them. As many as it takes to test it well: there is no limit, and they can scroll. Logging in is not a step.'),
  },
  async run({ title, steps }, job) {
    const cases = steps.map(({ name, expect }): TestCase => ({ name: clip(name, 90), expect: clip(expect, 160), status: 'waiting', ms: 0 }))
    const plan = job.tests.plan = {
      panel: {
        id: randomUUID(),
        type: 'test-results' as const,
        title,
        detail: job.project.name,
        isDemo: false,
        project: job.projectId,
        data: { command: '', plan: true, suites: [{ file: title, cases }] },
      },
      steps: cases,
      tried: new Map(),
    }
    showPlan(job, plan)
    job.log({ en: 'Made a test plan', nl: 'Testplan gemaakt' }, title)
    return `The plan is in their hands, with ${cases.length} steps. Begin with step 1: use_browser, with test set to 1.`
  },
})
