import type { Attachment, CompanionBackend, CompanionEvent } from '#shared/companion'

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

const pack = ({ name, file }: Attachment) => toBase64(file).then(data => ({ name, type: file.type, data }))

/** What Mimo is doing for this tab, so it can be picked up again after a reload. */
export interface Unfinished { id: string; project: string; comment?: string }
const TURNS = 'mimo-turns'

/** One for every project and every copy, because they can all be at work. */
const unfinished = () => JSON.parse(sessionStorage.getItem(TURNS) ?? '[]') as Unfinished[]
const keep = (turns: Unfinished[]) => sessionStorage.setItem(TURNS, JSON.stringify(turns))
export const unfinishedTurn = (project: string) => unfinished().find(turn => turn.project === project)
const forgetTurn = (id: string) => keep(unfinished().filter(turn => turn.id !== id))

/** Remembers which conversation this is. */
export interface Memory { session?: string }

/** Claude, by way of this app's own server. It works in one project, and the conversation carries on from one request to the next. */
export function createClaudeCompanion(project: string, memory: Memory): CompanionBackend {
  /** Passes on what a turn reports. Only when it is over or stopped is there nothing left to come back to. */
  async function* follow(id: string, response: Response): AsyncGenerator<CompanionEvent> {
    if (!response.ok || !response.body) {
      forgetTurn(id)
      throw new Error(`The companion answered with ${response.status}`)
    }
    let named = false
    for await (const line of lines(response.body)) {
      const event = JSON.parse(line) as CompanionEvent
      if (event.type === 'session') {
        named = true
        memory.session = event.id
        continue
      }
      // It could not even begin, so the conversation it had to go on with may be gone.
      if (event.type === 'failed' && !named) memory.session = undefined
      yield event
    }
    forgetTurn(id)
  }

  /** The server goes on when this page leaves, so stopping has to be said out loud. */
  function stopWith(signal: AbortSignal, id: string) {
    signal.addEventListener('abort', () => {
      forgetTurn(id)
      void fetch(`/api/companion/turns/${id}/stop`, { method: 'POST', keepalive: true }).catch(() => {})
    }, { once: true })
  }

  return {
    async* respond({ text, attachments, spoken, language, comment, finish }, signal) {
      const id = crypto.randomUUID()
      const body = JSON.stringify({ id, project, text, spoken, language, session: memory.session, comment, finish, attachments: await Promise.all(attachments.map(pack)) })
      if (signal.aborted) return
      stopWith(signal, id)
      keep([...unfinished().filter(turn => turn.project !== project), { id, project, comment: comment?.id }])
      yield* follow(id, await fetch('/api/companion/respond', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal }))
    },
    async* resume(id, signal) {
      stopWith(signal, id)
      yield* follow(id, await fetch(`/api/companion/turns/${id}`, { signal }))
    },
    answer: (question, answer) => $fetch(`/api/companion/questions/${question}`, { method: 'POST', body: { answer } }),
  }
}

async function* lines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const parts = rest.split('\n')
      rest = parts.pop()!
      yield* parts.filter(Boolean)
      if (done) return
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}
