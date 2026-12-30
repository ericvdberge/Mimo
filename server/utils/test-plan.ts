import type { TestCase, TestResultsArtifact } from '#shared/artifact'
import type { Job } from '../agents/job'

/** What Mimo is going through in the browser, step by step. It outlives a request, because you may have to log in halfway. */
export interface TestPlan {
  panel: TestResultsArtifact
  steps: TestCase[]
  /** What was really done for a step since it was last begun, by its number. `seen` once Mimo saw the page after it. */
  tried: Map<number, { began: number; seen: boolean }>
  /** The request in which it was last handed over. */
  shownIn?: AbortSignal
}

/** Shows the plan as it is now: handed over once per request, and brought up to date in their hands after that. */
export function showPlan({ emit, signal }: Pick<Job, 'emit' | 'signal'>, plan: TestPlan) {
  // Events are kept for a page that comes back, so each needs a copy of its own.
  emit({ type: plan.shownIn === signal ? 'update' : 'present', artifact: structuredClone(plan.panel) })
  plan.shownIn = signal
}

/** Finds a step by its number, counted from 1. */
export function stepOf({ tests, signal }: Pick<Job, 'tests' | 'signal'>, number: number) {
  const { plan } = tests
  if (!plan) throw new Error('There is no test plan. Start with make_test_plan.')
  const step = plan.steps[number - 1]
  if (!step) throw new Error(`The plan has no step ${number}, only 1 to ${plan.steps.length}.`)
  // Whatever an earlier request was in the middle of has stopped.
  if (plan.shownIn !== signal) restSteps(plan)
  return { plan, step }
}

function restSteps({ steps }: TestPlan) {
  for (const step of steps) if (step.status === 'running') step.status = 'waiting'
}

/** Mimo goes to work on a step, or goes on with it. Returns what to note about it. */
export function beginStep(job: Job, number: number) {
  const { plan, step } = stepOf(job, number)
  let tried = plan.tried.get(number)
  if (!tried || step.status !== 'running') {
    restSteps(plan)
    Object.assign(step, { status: 'running', ms: 0, error: undefined, note: undefined })
    plan.tried.set(number, tried = { began: Date.now(), seen: false })
    showPlan(job, plan)
  }
  tried.seen = false
  return tried
}
