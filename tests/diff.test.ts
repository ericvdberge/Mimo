import assert from 'node:assert/strict'
import { test } from 'node:test'
import { followSpot, parseUnifiedDiff, spotOf } from '../shared/diff.ts'

const added = (lines: string[]) => parseUnifiedDiff(`diff --git a/steps.ts b/steps.ts\nnew file mode 100644\n@@ -0,0 +1,${lines.length} @@\n${lines.map(line => `+${line}`).join('\n')}\n`)

const BEFORE = ['function a() {', '  one()', '}', '', 'function b() {', '  two()', '}']
const AFTER = ['function x() {', '  ten()', '}', '', 'function y() {', '  six()', '}', '', ...BEFORE]

function follow(line: number, after: string[]) {
  const [file] = added(BEFORE)
  const spot = spotOf(file!, file!.hunks[0]!.lines[line - 1]!)
  followSpot(added(after), spot)
  return spot
}

test('a comment moves along with its line', () => {
  assert.equal(follow(6, AFTER).line, 14)
})

test('a comment on a lone } stays with its own function', () => {
  assert.equal(follow(7, AFTER).line, 15)
  assert.equal(follow(3, AFTER).line, 11)
})

test('a comment keeps its place when its line is rewritten, and follows from there', () => {
  const rewritten = BEFORE.with(5, '  three()')
  const spot = follow(6, rewritten)
  assert.deepEqual([spot.line, spot.now], [6, 'three()'])
  followSpot(added(['// new', ...rewritten]), spot)
  assert.equal(spot.line, 7)
})
