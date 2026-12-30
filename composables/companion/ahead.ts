import type { Artifact } from '#shared/artifact'
import type { CompanionEvent } from '#shared/companion'

/**
 * Lets news about something that was handed over through at once. Everything else
 * waits its turn, and that can take a while: Mimo finishes its sentence first, or
 * still has its hands full. A test plan would stand still all that time.
 */
export async function* ahead(events: AsyncIterable<CompanionEvent>, update: (artifact: Artifact) => void): AsyncGenerator<CompanionEvent> {
  const queue: CompanionEvent[] = []
  /** What is handed over, by id. If that is still to happen, it has to be the latest version. */
  const handed = new Map<string, Extract<CompanionEvent, { type: 'present' }>>()
  let over = false
  let problem: { error: unknown } | undefined
  let wake = () => {}

  void (async () => {
    try {
      for await (const event of events) {
        if (event.type === 'update') {
          const before = handed.get(event.artifact.id)
          if (before) before.artifact = event.artifact
          update(event.artifact)
          continue
        }
        const next = event.type === 'present' ? { ...event } : event
        if (next.type === 'present') handed.set(next.artifact.id, next)
        queue.push(next)
        wake()
      }
    } catch (error) {
      problem = { error }
    }
    over = true
    wake()
  })()

  while (true) {
    if (queue.length) yield queue.shift()!
    else if (problem) throw problem.error
    else if (over) return
    else await new Promise<void>((resolve) => { wake = resolve })
  }
}
