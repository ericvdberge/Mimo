import { createDemoArtifact, FAILING_TESTS } from '~/data/demo-artifacts'
import type { ArtifactType } from '~/types/artifact'
import { phrasesFor } from '~/utils/phrases'
import type { CompanionBackend, CompanionEvent, CompanionRequest, Ears } from './types'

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

type Scenario = ArtifactType | 'failure'

/** First match wins, so the more specific words come first. */
const INTENTS: [RegExp, Scenario][] = [
  [/\b(fail\w*|error\w*|broke\w*|break\w*|bugs?|wrong|crash\w*)\b/i, 'failure'],
  [/\b(reviews?|comments?|feedback|remarks?|pr)\b/i, 'review'],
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
    line: 'Three small files changed. Here’s the diff.',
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
  'failure': {
    steps: ['Running the watering tests', 'Hmm, looking closer'],
    line: 'One test broke. The can keeps pouring after you let go.',
  },
}

/** What Mimo says when handing over a sample. */
export const demoLine = (type: ArtifactType) => SCRIPT[type].line

const ROTATION: ArtifactType[] = ['video', 'git-diff', 'screenshot', 'test-results', 'review', 'live-preview', 'activity']

const TRANSCRIPT = 'Show me how the new watering flow feels'

/** Plays back scripted answers. Nothing leaves the browser and no model is involved. */
export function createMockCompanion(): CompanionBackend {
  let turn = 0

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

    yield { type: 'say', text: line }
    if (scenario === 'failure') {
      yield { type: 'present', artifact: createDemoArtifact('test-results', FAILING_TESTS) }
      yield { type: 'state', state: 'ERROR' }
      return
    }
    yield { type: 'present', artifact: createDemoArtifact(scenario) }
    if (scenario === 'test-results') {
      await pause(500, signal)
      yield { type: 'state', state: 'SUCCESS' }
    }
  }

  return { respond }
}

/** Goes through the motions of a comment. There is no code behind the samples, and the answer says so. */
async function* handle({ id, file }: NonNullable<CompanionRequest['comment']>, language: string, signal: AbortSignal): AsyncGenerator<CompanionEvent> {
  const { doing, sampleFix } = phrasesFor(language)
  const name = file.split('/').at(-1)!

  yield { type: 'state', state: 'THINKING' }
  await pause(1300, signal)
  yield { type: 'state', state: 'WORKING' }
  yield { type: 'activity', text: doing.Read(name) }
  await pause(1500, signal)
  yield { type: 'activity', text: doing.Edit(name) }
  await pause(1900, signal)
  yield { type: 'activity', text: '' }
  yield { type: 'comment', id, text: sampleFix, fixed: true }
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
  }
}
