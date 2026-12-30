import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Artifact } from '../shared/artifact.ts'
import type { CompanionEvent } from '../shared/companion.ts'
import { ahead } from '../composables/companion/ahead.ts'

const plan = (title: string) => ({ id: 'plan', title }) as Artifact
const tick = () => new Promise(done => setImmediate(done))

test('a test plan goes on while Mimo is still talking', async () => {
  const seen: string[] = []
  async function* events(): AsyncGenerator<CompanionEvent> {
    yield { type: 'say', text: 'one' }
    yield { type: 'present', artifact: plan('waiting') }
    yield { type: 'update', artifact: plan('running') }
    yield { type: 'say', text: 'two' }
    yield { type: 'update', artifact: plan('passed') }
  }
  const rest = ahead(events(), ({ title }) => seen.push(title))
  assert.deepEqual((await rest.next()).value, { type: 'say', text: 'one' })
  await tick()
  assert.deepEqual(seen, ['running', 'passed'])
  // It was not handed over yet, so it has to be the latest.
  assert.deepEqual((await rest.next()).value, { type: 'present', artifact: plan('passed') })
  assert.deepEqual((await rest.next()).value, { type: 'say', text: 'two' })
  assert.ok((await rest.next()).done)
})

test('what goes wrong comes after what went before', async () => {
  async function* events(): AsyncGenerator<CompanionEvent> {
    yield { type: 'say', text: 'one' }
    throw new Error('gone')
  }
  const rest = ahead(events(), () => {})
  await rest.next()
  await assert.rejects(rest.next(), /gone/)
})
