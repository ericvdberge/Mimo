import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CompanionEvent } from '../shared/companion.ts'
import { openTurn, stopTurn, watchTurn } from '../server/utils/turns.ts'

const say = (text: string): CompanionEvent => ({ type: 'say', text })
const ask = (id: string): CompanionEvent => ({ type: 'ask', question: { id, kind: 'command', what: 'ls' } })

/** A turn that does what the test tells it to. */
function begin(id: string) {
  let emit!: (event: CompanionEvent) => void
  let end!: () => void
  let signal!: AbortSignal
  let takesLong!: () => void
  openTurn(id, (report, aborted, long) => {
    [emit, signal, takesLong] = [report, aborted, long]
    return new Promise<void>((done) => { end = done })
  })
  const look = () => {
    const seen: (CompanionEvent | null)[] = []
    return { seen, leave: watchTurn(id, event => seen.push(event), question => question === 'open')! }
  }
  return { emit, end, signal, takesLong, look }
}

test('a page that comes back hears what matters, and then the rest', async () => {
  const turn = begin('back')
  const before = turn.look()
  for (const event of [say('one'), ask('answered'), ask('open'), say('two')]) turn.emit(event)
  before.leave()
  turn.emit({ type: 'failed' })
  const after = turn.look()
  assert.deepEqual(after.seen, [ask('open'), say('two'), { type: 'failed' }])
  turn.end()
  await new Promise(done => setImmediate(done))
  assert.equal(after.seen.at(-1), null)
  assert.equal(before.seen.length, 4)
  assert.equal(turn.look().seen.at(-1), null)
})

test('a page that comes back sees a test plan as it is now', () => {
  const update = (id: string, title: string) => ({ type: 'update', artifact: { id, title } }) as CompanionEvent
  const turn = begin('plan')
  for (const event of [update('a', 'one'), update('b', 'one'), update('a', 'two')]) turn.emit(event)
  assert.deepEqual(turn.look().seen, [update('b', 'one'), update('a', 'two')])
  turn.end()
})

test('stops when told to, and when nobody comes back', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const told = begin('told')
  told.look()
  stopTurn('told')
  assert.ok(told.signal.aborted)

  const short = begin('short')
  const page = short.look()
  t.mock.timers.tick(120_000)
  assert.ok(!short.signal.aborted)
  page.leave()
  t.mock.timers.tick(59_000)
  const again = short.look()
  t.mock.timers.tick(120_000)
  assert.ok(!short.signal.aborted)
  again.leave()
  t.mock.timers.tick(61_000)
  assert.ok(short.signal.aborted)

  const review = begin('review')
  review.takesLong()
  review.look().leave()
  t.mock.timers.tick(20 * 60_000)
  assert.ok(!review.signal.aborted)
  t.mock.timers.tick(11 * 60_000)
  assert.ok(review.signal.aborted)
  assert.equal(watchTurn('gone', () => {}, () => false), null)
})
