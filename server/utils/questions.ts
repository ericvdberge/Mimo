import { randomUUID } from 'node:crypto'
import type { Answer, CompanionEvent, Question } from '#shared/companion'

/** Questions someone still has to answer, by id. */
const open = new Map<string, (answer: Answer) => void>()

/** Asks whether a command may run, and waits for the answer. Stopping the turn counts as a no. */
export function ask(question: Omit<Question, 'id'>, emit: (event: CompanionEvent) => void, signal: AbortSignal) {
  return new Promise<Answer>((done) => {
    if (signal.aborted) return done('no')
    const id = randomUUID()
    const settle = (answer: Answer) => {
      signal.removeEventListener('abort', stop)
      open.delete(id)
      done(answer)
    }
    const stop = () => settle('no')
    signal.addEventListener('abort', stop, { once: true })
    open.set(id, settle)
    emit({ type: 'ask', question: { id, ...question } })
  })
}

/** Answering twice, or after the turn was stopped, does nothing. */
export const answerQuestion = (id: string, answer: Answer) => open.get(id)?.(answer)
