import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { CompanionEvent } from '../shared/companion.ts'
import { answerQuestion, ask } from '../server/utils/questions.ts'

const config = { companionAllow: '' }
Object.assign(globalThis, { useRuntimeConfig: () => config })

function question(signal = new AbortController().signal) {
  const events: CompanionEvent[] = []
  return { events, answer: ask({ kind: 'command', what: 'npm install' }, event => events.push(event), signal) }
}

test('with everything allowed nobody is asked', async () => {
  config.companionAllow = 'everything'
  const { events, answer } = question()
  assert.equal(await answer, 'yes')
  assert.deepEqual(events, [])
  assert.equal(await question(AbortSignal.abort()).answer, 'no')
})

test('without it, the answer is theirs', async () => {
  config.companionAllow = ''
  const { events, answer } = question()
  const asked = events.find(event => event.type === 'ask')
  assert.ok(asked)
  answerQuestion(asked.question.id, 'no')
  assert.equal(await answer, 'no')
})

test('the command changes one line in .env and leaves the rest', () => {
  const folder = mkdtempSync(join(tmpdir(), 'mimo-'))
  const env = join(folder, '.env')
  const run = (...args: string[]) => {
    assert.equal(spawnSync(process.execPath, [join(import.meta.dirname, '../allow-all.mjs'), ...args], { cwd: folder }).status, 0)
    return readFileSync(env, 'utf8')
  }
  try {
    writeFileSync(env, 'NUXT_COMPANION=claude\nANTHROPIC_API_KEY=abc')
    assert.equal(run(), 'NUXT_COMPANION=claude\nANTHROPIC_API_KEY=abc\nNUXT_COMPANION_ALLOW=everything\n')
    assert.equal(run(), 'NUXT_COMPANION=claude\nANTHROPIC_API_KEY=abc\nNUXT_COMPANION_ALLOW=everything\n')
    assert.equal(run('off'), 'NUXT_COMPANION=claude\nANTHROPIC_API_KEY=abc\nNUXT_COMPANION_ALLOW=\n')
    rmSync(env)
    assert.match(run(), /^NUXT_COMPANION=claude$[^]*^NUXT_COMPANION_ALLOW=everything$/m)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
