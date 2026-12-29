import { randomUUID } from 'node:crypto'
import type { Answer, CompanionEvent, Question } from '#shared/companion'

/** Questions someone still has to answer, by id. */
const waiting = new Map<string, (answer: Answer) => void>()

/** Whether they chose, with `npm run allow-all`, not to be asked anything. */
export const allowsEverything = () => useRuntimeConfig().companionAllow === 'everything'

/** Asks whether something may happen, and waits for the answer. Stopping the turn counts as a no. */
export function ask(question: Omit<Question, 'id'>, emit: (event: CompanionEvent) => void, signal: AbortSignal) {
  return new Promise<Answer>((done) => {
    if (signal.aborted) return done('no')
    if (allowsEverything()) return done('yes')
    const id = randomUUID()
    const settle = (answer: Answer) => {
      signal.removeEventListener('abort', stop)
      waiting.delete(id)
      if (answer !== 'no') emit({ type: 'state', state: 'WORKING' })
      done(answer)
    }
    const stop = () => settle('no')
    signal.addEventListener('abort', stop, { once: true })
    waiting.set(id, settle)
    emit({ type: 'state', state: 'LISTENING' })
    emit({ type: 'ask', question: { id, ...question } })
  })
}

/** Whether someone still has to answer it. */
export const isWaiting = (id: string) => waiting.has(id)

/** Answering twice, or after the turn was stopped, does nothing. */
export const answerQuestion = (id: string, answer: Answer) => waiting.get(id)?.(answer)
