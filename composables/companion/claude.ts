import type { Attachment, CompanionBackend, CompanionEvent } from '#shared/companion'

const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

const pack = ({ name, file }: Attachment) => toBase64(file).then(data => ({ name, type: file.type, data }))

/** Claude, by way of this app's own server. It works in one project, and the conversation carries on from one request to the next. */
export function createClaudeCompanion(project: string): CompanionBackend {
  let session: string | undefined

  return {
    async* respond({ text, attachments, spoken, language, comment }, signal) {
      const response = await fetch('/api/companion/respond', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project, text, spoken, language, session, comment, attachments: await Promise.all(attachments.map(pack)) }),
        signal,
      })
      if (!response.ok || !response.body) throw new Error(`The companion answered with ${response.status}`)
      for await (const line of lines(response.body)) {
        const event = JSON.parse(line) as CompanionEvent
        if (event.type === 'session') session = event.id
        else yield event
      }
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
