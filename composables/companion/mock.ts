import type { Answer, CompanionBackend, CompanionEvent, CompanionRequest, Ears } from '#shared/companion'
import { phrasesFor } from '#shared/phrases'
import { createDemoArtifact, createDemoPlan, FAILING_TESTS, PLAN_LENGTH, type SampleType } from '~/composables/artifacts/demo'
import { createDemoWalk, FIXABLE, FIXED } from '~/composables/artifacts/demo-walk'

/** Resolves after `ms`, or rejects as soon as the signal aborts. */
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', stop, { once: true })
    function done() { signal.removeEventListener('abort', stop); resolve() }
    function stop() { clearTimeout(timer); reject(signal.reason) }
  })
}

type Scenario = SampleType | 'failure' | 'walk' | 'plan' | 'question'

/** First match wins, so the more specific words come first. */
const INTENTS: [RegExp, Scenario][] = [
  [/\bpr\b|\bpull[ -]?request|\breview\b.*\b(branch|\d+)\b/i, 'walk'],
  [/\b(push|install|deploy|publish)\w*\b/i, 'question'],
  [/\bbrowser\b|\btest ?plan/i, 'plan'],
  [/\b(fail\w*|error\w*|broke\w*|break\w*|bugs?|wrong|crash\w*)\b/i, 'failure'],
  [/\b(reviews?|comments?|feedback|remarks?)\b/i, 'review'],
  [/\b(diffs?|code|chang\w*|commits?|patch|git)\b/i, 'git-diff'],
  [/\b(tests?|specs?|pass\w*|ci|coverage)\b/i, 'test-results'],
  [/\b(screenshots?|pictures?|images?|photos?|looks?|design)\b/i, 'screenshot'],
  [/\b(previews?|live|try|open|run)\b/i, 'live-preview'],
  [/\b(activity|status|progress|updates?|so far|today)\b/i, 'activity'],
  [/\b(videos?|watch|walk\w*|record\w*|demo|flow|feels?|show)\b/i, 'video'],
]

const SCRIPT: Record<Scenario, { steps: string[]; line: string }> = {
  'video': {
    steps: ['Opening the watering flow', 'Recording a run-through'],
    line: 'I filmed the new watering flow. Have a look.',
  },
  'git-diff': {
    steps: ['Reading WateringSheet.vue', 'Tidying up the pour logic'],
    line: 'Four small files changed. Here’s the diff.',
  },
  'screenshot': {
    steps: ['Starting the app', 'Finding a good angle'],
    line: 'This is how the plant shelf looks now.',
  },
  'test-results': {
    steps: ['Running the watering tests', 'Checking the reminders'],
    line: 'All green. I skipped one that needs a real device.',
  },
  'review': {
    steps: ['Reading my own changes', 'Looking for what I missed'],
    line: 'I went over my own work. Two things fixed, one is up to you.',
  },
  'live-preview': {
    steps: ['Building the preview', 'Warming it up'],
    line: 'It’s running. Go on, water something.',
  },
  'activity': {
    steps: ['Going back over my notes'],
    line: 'Here’s what I’ve done so far.',
  },
  'walk': {
    steps: ['Reading 9 files', 'Working out what belongs together'],
    line: 'First, what it’s about. How did it go before, and how does it go now?',
  },
  'plan': {
    steps: ['Reading how watering works', 'Making a test plan'],
    line: 'I’ll water a plant the way you would. Watch along.',
  },
  'question': {
    steps: ['Checking what is ready'],
    line: 'Done. As far as samples go, that is.',
  },
  'failure': {
    steps: ['Running the watering tests', 'Hmm, looking closer'],
    line: 'One test broke. The can keeps pouring after you let go.',
  },
}

/** What Mimo says when handing over a sample. */
export const demoLine = (type: SampleType | 'walk') => SCRIPT[type].line

const ROTATION: (SampleType | 'walk')[] = ['video', 'git-diff', 'screenshot', 'test-results', 'review', 'walk', 'live-preview', 'activity']

const TRANSCRIPT = 'Show me how the new watering flow feels'

/** Plays back scripted answers. Nothing leaves the browser and no model is involved. */
export function createMockCompanion(): CompanionBackend {
  let turn = 0
  let plans = 0
  const waiting = new Map<string, (answer: Answer) => void>()

  async function* respond(request: CompanionRequest, signal: AbortSignal): AsyncGenerator<CompanionEvent> {
    if (request.comment) return yield* handle(request.comment, request.language, signal)
    const scenario = INTENTS.find(([pattern]) => pattern.test(request.text))?.[1] ?? ROTATION[turn++ % ROTATION.length]!
    const { steps, line } = SCRIPT[scenario]

    yield { type: 'state', state: 'THINKING' }
    yield { type: 'activity', text: 'Let me think' }
    await pause(2100, signal)

    yield { type: 'state', state: 'WORKING' }
    for (const step of steps) {
      yield { type: 'activity', text: step }
      await pause(1500, signal)
    }

    if (scenario === 'question') {
      const id = crypto.randomUUID()
      const answer = new Promise<Answer>((resolve, reject) => {
        waiting.set(id, resolve)
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
      yield { type: 'state', state: 'LISTENING' }
      yield { type: 'ask', question: { id, kind: 'command', what: 'git push origin watering', why: 'Puts the watering flow where the others can see it.' } }
      if (await answer === 'no') return yield { type: 'say', text: 'Okay, I’ll leave it.' }
      yield { type: 'say', text: line }
      yield { type: 'state', state: 'SUCCESS' }
      return
    }

    yield { type: 'say', text: line }
    if (scenario === 'failure') {
      yield { type: 'present', artifact: createDemoArtifact('test-results', FAILING_TESTS) }
      yield { type: 'state', state: 'ERROR' }
      return
    }
    if (scenario === 'walk') {
      yield { type: 'walk', walk: createDemoWalk() }
      return
    }
    if (scenario === 'plan') {
      const id = `demo-plan-${++plans}`
      yield { type: 'present', artifact: createDemoPlan(id, -1) }
      await pause(2600, signal)
      for (let at = 0; at <= PLAN_LENGTH; at++) {
        yield { type: 'update', artifact: createDemoPlan(id, at) }
        if (at < PLAN_LENGTH) await pause(1700, signal)
      }
      yield { type: 'state', state: 'SUCCESS' }
      yield { type: 'say', text: 'It all works. The fern isn’t thirsty any more.' }
      return
    }
    yield { type: 'present', artifact: createDemoArtifact(scenario) }
    if (scenario === 'test-results') {
      await pause(500, signal)
      yield { type: 'state', state: 'SUCCESS' }
    }
  }

  return { respond, answer: async (question, answer) => waiting.get(question)?.(answer) }
}

/** Goes through the motions of a comment. There is no code behind the samples, and the answer says so. One fix is written out, to show how it looks. */
async function* handle({ id, file, title }: NonNullable<CompanionRequest['comment']>, language: string, signal: AbortSignal): AsyncGenerator<CompanionEvent> {
  const { doing, sampleFix } = phrasesFor(language)
  const name = file.split('/').at(-1)!

  yield { type: 'state', state: 'THINKING' }
  await pause(1300, signal)
  yield { type: 'state', state: 'WORKING' }
  yield { type: 'activity', text: doing.Read(name) }
  await pause(1500, signal)
  yield { type: 'activity', text: doing.Edit(name) }
  await pause(1900, signal)
  if (title === FIXABLE) yield { type: 'comment', id, text: 'The button holds on to the pointer now, so it always hears you let go.', fixed: true, parts: FIXED }
  else yield { type: 'comment', id, text: sampleFix, fixed: true }
}

/** Stands in for the microphone when no speech recognition is installed. Says one sentence, then stops. */
export function createSampleEars(): Ears {
  let finished = false

  return {
    async* hear(signal) {
      finished = false
      yield { text: '', final: false }
      await pause(900, signal)
      const words = TRANSCRIPT.split(' ')
      let said = 0
      while (said < words.length && !finished) {
        yield { text: words.slice(0, ++said).join(' '), final: false }
        await pause(190 + (said % 3) * 80, signal)
      }
      if (!finished) await pause(600, signal)
      yield { text: words.slice(0, said).join(' '), final: true }
    },
    finish: () => { finished = true },
    forget: () => {},
  }
}
