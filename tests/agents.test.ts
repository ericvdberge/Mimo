import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PermissionUpdate } from '@anthropic-ai/claude-agent-sdk'
import { toMessage } from '../server/agents/message.ts'
import { mimo } from '../server/agents/mimo.ts'
import { permissionFor } from '../server/agents/permission.ts'
import { Turn } from '../server/agents/turn.ts'
import { aJob, aProject, settings } from './a-job.ts'

const id = '33333333-3333-4333-8333-333333333333'
const options = { signal: new AbortController().signal, toolUseID: '1', requestId: '1' }
const rule = (ruleContent: string, more: object = {}) => ({ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent }], ...more }) as PermissionUpdate
const push = { command: 'git push', description: 'Puts it online' }

test('a command waits for a yes, and says what it is for', async () => {
  const { job, heard } = await aJob(aProject(), {}, ['yes', 'no'])
  const may = permissionFor(job)
  assert.deepEqual(await may('Bash', push, options), { behavior: 'allow' })
  assert.equal((await may('Bash', push, options))?.behavior, 'deny')
  assert.deepEqual(heard('ask').map(({ question: { kind, what, why } }) => [kind, what, why]), Array(2).fill(['command', 'git push', 'Puts it online']))
  assert.equal(job.commands.size, 0)
})

test('“don’t ask again” says what it covers, and lasts for the conversation', async () => {
  const place = aProject()
  const { job, heard } = await aJob(place, {}, ['always'])
  await permissionFor(job)('Bash', push, { ...options, suggestions: [rule('git push:*')] })
  assert.equal(heard('ask')[0]!.question.always, 'git push')
  assert.deepEqual([...job.commands], ['git push:*'])
  job.remember(id)
  assert.deepEqual([...(await aJob(place, { session: id })).job.commands], ['git push:*'])
  assert.deepEqual([...(await aJob(place)).job.commands], [])
})

test('“don’t ask again” is not on offer when it would cover something else', async () => {
  const { job, heard } = await aJob(aProject(), {}, ['always', 'always', 'always'])
  const may = permissionFor(job)
  await may('Bash', push, { ...options, suggestions: [rule('git push:*', { destination: 'session' })] })
  await may('Bash', push, { ...options, suggestions: [rule('git push:*'), rule('', { rules: [{ toolName: 'Read' }] })] })
  await may('Bash', push, { ...options, suggestions: [rule('git push:*')], suppressAlwaysAllowRule: true })
  assert.deepEqual(heard('ask').map(({ question }) => question.always), [undefined, undefined, undefined])
  assert.equal(job.commands.size, 0)
})

test('Mimo’s own tools never ask, and nothing reaches outside the project', async () => {
  const { job, heard } = await aJob(aProject())
  assert.equal((await permissionFor(job)('mcp__stage__run_tests', {}, options))?.behavior, 'allow')
  assert.equal((await permissionFor(job)('WebFetch', {}, options))?.behavior, 'deny')
  assert.deepEqual(heard('ask'), [])
})

test('with everything allowed, nobody is asked', async () => {
  const { job, heard } = await aJob(aProject())
  settings.companionAllow = 'everything'
  try {
    assert.equal((await permissionFor(job)('Bash', push, options))?.behavior, 'allow')
  } finally {
    settings.companionAllow = ''
  }
  assert.deepEqual(heard('ask'), [])
})

test('changes that are not in the folder leave Mimo nothing to change them with', () => {
  for (const tool of ['Edit', 'Write', 'Bash']) assert.deepEqual([mimo.builtIn(true).includes(tool), mimo.builtIn(false).includes(tool)], [true, false])
})

test('doing the same twice is one line in the notes, in their language', async () => {
  const { job } = await aJob(aProject(), { language: 'nl' })
  const words = { en: 'Ran the tests', nl: 'Tests gedraaid' }
  job.log(words, '1')
  job.log(words, '2')
  job.log('Iets anders')
  job.log(words, '3')
  assert.deepEqual(job.journal.map(({ label, detail }) => [label, detail]), [['Tests gedraaid', '2'], ['Iets anders', undefined], ['Tests gedraaid', '3']])
  const german = await aJob(aProject(), { language: 'de' })
  german.job.log(words)
  assert.equal(german.job.journal[0]!.label, 'Ran the tests')
})

test('a comment that was interrupted still knows what was changed for it', async () => {
  const place = aProject()
  const comment = { id: 'interrupted', file: 'src/a.ts', line: 1, removed: false, messages: [{ by: 'you' as const, text: 'Shorter' }], files: [] }
  const first = await aJob(place, { comment })
  first.job.comment!.touched.add('src/a.ts')
  place.write('src/a.ts', 'short\n')
  const again = await aJob(place, { comment })
  assert.deepEqual([again.job.comment!.before, [...again.job.comment!.touched]], ['', ['src/a.ts']])
  again.job.emit({ type: 'comment', id: comment.id, text: 'Done', fixed: true })
  assert.deepEqual([...(await aJob(place, { comment })).job.comment!.touched], [])
})

test('a review that is gone cannot be finished', async () => {
  await assert.rejects(aJob(aProject(), { finish: { walk: 'gone', ending: 'wait', comments: [] } }), /not open any more/)
})

const said = (turn: Partial<Turn>, live = true) => {
  const { content } = toMessage(Turn.parse({ id, text: '', project: 'p', ...turn }), { live }).message
  return content as { type: string; text?: string }[]
}

test('Claude gets the words, how they were said, and what came along', () => {
  assert.deepEqual(said({ text: ' Hi ', spoken: true }), [{ type: 'text', text: '(spoken) Hi' }])
  const files = said({ attachments: [{ name: 'a.png', type: 'image/png', data: 'AAAA' }, { name: 'a.pdf', type: 'application/pdf', data: 'AAAA' }, { name: 'a.txt', type: 'text/plain', data: btoa('hello') }] })
  assert.deepEqual(files.map(({ type }) => type), ['image', 'document', 'text', 'text'])
  assert.equal(files[2]!.text, 'Attached file “a.txt”:\n\nhello')
  assert.match(files[3]!.text!, /what I attached/)
})

test('Claude gets a comment with its line, and what was said before in the right order', () => {
  const comment = { id: 'c', file: 'a.ts', line: 4, removed: true, code: 'const a = 1', messages: [{ by: 'you' as const, text: 'Why?' }, { by: 'mimo' as const, text: 'Speed' }, { by: 'you' as const, text: 'Take it out' }], files: [], part: { walk: 'w', id: 2 } }
  const text = said({ comment }, false)[0]!.text!
  assert.match(text, /part 2[^]*a line you took out, which was line 4[^]*> const a = 1[^]*They: Why\?\nYou: Speed\n[^]*cannot change them here[^]*They write: Take it out$/)
  assert.doesNotMatch(said({ comment })[0]!.text!, /cannot change them here/)
})
