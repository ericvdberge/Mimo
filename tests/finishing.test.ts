import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ReviewComment } from '../shared/artifact.ts'
import { outgoing } from '../shared/review.ts'
import { aboutFinishing } from '../server/utils/finishing.ts'

const comment = (id: string, more: Partial<ReviewComment> = {}): ReviewComment => ({ id, file: 'a.ts', line: 3, status: 'open', messages: [{ by: 'mimo', text: 'Why?' }, { by: 'you', text: 'No idea' }], ...more })
const request = { walk: 'w', name: 'PR 7', pull: { number: 7, url: '' }, head: 'abc123', comments: [] }

test('what is still open goes along, without the talk about it', () => {
  const comments = [comment('1', { title: 'Odd' }), comment('2', { status: 'fixed' }), comment('3', { sent: true }), comment('4', { status: 'queued' })]
  assert.deepEqual(outgoing(comments).map(({ id, text }) => [id, text]), [['1', '**Odd**\n\nWhy?']])
})

test('Claude hears what has to be true at the end, not how one platform does it', () => {
  const wait = aboutFinishing({ ...request, ending: 'wait', comments: [{ id: 'x', file: 'src/a.ts', text: 'Why?', line: 4, removed: true }, { id: 'y', file: 'src/b.ts', text: 'Hm' }] })
  assert.match(wait, /waiting for author, changes requested/)
  assert.match(wait, /"number": 1,[^}]*"side": "old"/)
  assert.match(wait, /"number": 2,\s+"file": "src\/b.ts",\s+"text": "Hm"\s+}/)
  const approve = aboutFinishing({ ...request, ending: 'approve' })
  assert.match(approve, /up to commit abc123.*do not approve/)
  for (const text of [wait, approve]) assert.doesNotMatch(text, /github|azure|gitlab|bitbucket/i)
})

test('for a branch, Claude first finds the pull request, and does not guess', () => {
  for (const ending of ['approve', 'wait'] as const) {
    const text = aboutFinishing({ ...request, name: 'review/pr-7', pull: undefined, ending })
    assert.match(text, /reviewing the branch review\/pr-7/)
    assert.match(text, /not sure which one it is, or there is none, change nothing/)
    assert.equal(/do not approve/.test(text), ending === 'approve')
  }
})
