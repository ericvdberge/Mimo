import assert from 'node:assert/strict'
import { test } from 'node:test'
import { carryOver, clip, divide, fillGaps, isChange, linesOf, patchOf, readChanges } from '../server/utils/division.ts'
import { parseUnifiedDiff } from '../shared/diff.ts'

const RAW = `diff --git a/src/pour.ts b/src/pour.ts
index 1111111..2222222 100644
--- a/src/pour.ts
+++ b/src/pour.ts
@@ -1,8 +1,10 @@
 import { ref } from 'vue'
-const amount = 0
+const amount = ref(0)
 
 export function start() {
   resume()
+  sound.play()
 }
 
+export const GOAL = 3
 export function stop() {}
diff --git a/src/new name.ts b/src/new name.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/src/new name.ts
@@ -0,0 +1,5 @@
+one()
+
+two()
+
+three()
diff --git a/lib/old.ts b/src/moved.ts
similarity index 100%
rename from lib/old.ts
rename to src/moved.ts
diff --git a/package-lock.json b/package-lock.json
index 4444444..5555555 100644
--- a/package-lock.json
+++ b/package-lock.json
@@ -1,1 +1,1 @@
-{}
+{ "a": 1 }
`
const files = readChanges(RAW)
const whole = [{ file: 'src/moved.ts' }, { file: 'package-lock.json' }]

test('reads names, moves and files nobody reads', () => {
  assert.deepEqual(files.map(({ path, status, unread }) => [path, status, unread]), [
    ['src/pour.ts', 'changed', undefined],
    ['src/new name.ts', 'added', undefined],
    ['src/moved.ts', 'moved', undefined],
    ['package-lock.json', 'changed', 'generated'],
  ])
})

test('refuses a division that leaves out a line', () => {
  const { problems } = divide(files, [[{ file: 'src/pour.ts', lines: '2-3' }, { file: 'src/new name.ts' }, ...whole]])
  assert.deepEqual(problems, ['src/pour.ts: 7, 10 are in no part yet.'])
})

test('refuses a line that is in two parts, a file that is not there and a part without changes', () => {
  const { problems } = divide(files, [
    [{ file: 'src/pour.ts', lines: '1-7' }, { file: 'src/new name.ts' }, ...whole],
    [{ file: 'src/pour.ts', lines: '7-10' }, { file: 'src/gone.ts' }],
    [{ file: 'src/pour.ts', lines: '1' }],
  ])
  assert.deepEqual(problems, [
    'src/pour.ts: 7 is in part 2, but also in an earlier part.',
    'Part 2: src/gone.ts is not one of the changed files.',
    'Part 3 has no changes in it.',
  ])
})

test('refuses numbers that do not exist, and two parts that both want the rest', () => {
  const { problems } = divide(files, [
    [{ file: 'src/pour.ts', lines: '2-99' }, { file: 'src/pour.ts' }, { file: 'src/new name.ts' }, ...whole],
    [{ file: 'src/new name.ts' }],
  ])
  assert.match(problems[0]!, /“2-99” does not exist in src\/pour\.ts\. Its lines are numbered 1 to 11/)
  assert.match(problems[1]!, /both without lines/)
})

test('an empty line goes with its neighbour', () => {
  const { problems, division } = divide(files, [
    [{ file: 'src/pour.ts' }, { file: 'src/new name.ts', lines: '1' }, ...whole],
    [{ file: 'src/new name.ts', lines: '3, 5' }],
  ])
  assert.deepEqual(problems, [])
  assert.deepEqual(division.get('src/new name.ts')!.lines, [1, 1, 2, 2, 2])
})

test('a part shows its own lines with the right numbers, and none of the others', () => {
  const { division } = divide(files, [
    [{ file: 'src/pour.ts', lines: '1-3' }, ...whole],
    [{ file: 'src/new name.ts' }, { file: 'src/pour.ts' }],
  ])
  const [first, second] = [1, 2].map(part => parseUnifiedDiff(patchOf(files, division, part, ['src/new name.ts'])))
  const changed = (list: typeof first, path: string) => list!.find(file => file.path === path)!.hunks.flatMap(hunk => hunk.lines).filter(line => line.kind !== 'context').map(line => [line.newNumber ?? line.oldNumber, line.text])
  assert.deepEqual(changed(first, 'src/pour.ts'), [[2, 'const amount = 0'], [2, 'const amount = ref(0)']])
  assert.deepEqual(changed(second, 'src/pour.ts'), [[6, '  sound.play()'], [9, 'export const GOAL = 3']])
  assert.deepEqual(second!.map(file => file.path), ['src/new name.ts', 'src/pour.ts'])
})

test('after a fix, known lines stay in their part and new ones go to the part it was for', () => {
  const { division } = divide(files, [
    [{ file: 'src/pour.ts' }, ...whole],
    [{ file: 'src/new name.ts', lines: '1-2' }],
    [{ file: 'src/new name.ts', lines: '3-5' }],
  ])
  const after = readChanges(RAW.replace('+1,5 @@', '+1,6 @@').replace('+two()', '+two(true)\n+more()'))
  const owners = carryOver(files, division, after, 2)
  assert.deepEqual(owners.get('src/new name.ts')!.lines, [2, 2, 2, 2, 3, 3])
  for (const file of after) {
    const mine = owners.get(file.path)!
    assert.ok(mine.whole || linesOf(file).every((line, i) => isChange(line) === mine.lines[i]! > 0), file.path)
  }
})

test('new lines of another part stand around a line, without being up for review', () => {
  const added = readChanges(`diff --git a/a.ts b/a.ts
index 1..2 100644
--- a/a.ts
+++ b/a.ts
@@ -1,4 +1,8 @@
 start()
-old()
-older()
+one()
+two()
+three()
+four()
+five()
+six()
 end()
`)
  const { division, problems } = divide(added, [[{ file: 'a.ts', lines: '6' }], [{ file: 'a.ts' }]])
  assert.deepEqual(problems, [])
  const [file] = parseUnifiedDiff(patchOf(added, division, 1))
  assert.deepEqual(file!.hunks.flatMap(hunk => hunk.lines).map(({ kind, text, oldNumber, newNumber }) => [kind, text, oldNumber, newNumber]), [
    ['context', 'start()', 1, 1],
    ['context', 'one()', undefined, 2],
    ['context', 'two()', undefined, 3],
    ['add', 'three()', undefined, 4],
    ['context', 'four()', undefined, 5],
    ['context', 'five()', undefined, 6],
    ['context', 'six()', undefined, 7],
  ])
  assert.deepEqual(file!.hunks.map(({ follows }) => follows), [false, true])
  assert.deepEqual([file!.added, file!.removed], [1, 0])
})

test('gives left over lines to the only part of their file, and drops parts without changes', () => {
  const { division } = divide(files, [[{ file: 'src/gone.ts' }], [{ file: 'src/pour.ts', lines: '2-3' }, { file: 'src/new name.ts' }, ...whole]])
  const { division: full, parts, left } = fillGaps(files, division, 2)
  assert.deepEqual([parts, left], [[2], 0])
  for (const file of files) {
    const { lines } = full.get(file.path)!
    if (!file.unread) assert.ok(linesOf(file).every((line, i) => lines[i] === (isChange(line) ? 1 : 0)))
  }
})

test('puts lines that could go either way, and files nobody mentioned, in a part of their own', () => {
  const { division } = divide(files, [[{ file: 'src/pour.ts', lines: '2-3' }], [{ file: 'src/pour.ts', lines: '7' }, { file: 'src/new name.ts' }]])
  const { division: full, parts, left } = fillGaps(files, division, 2)
  assert.deepEqual([parts, left], [[1, 2, 0], 1])
  assert.equal(full.get('src/pour.ts')!.lines[9], 3)
  assert.deepEqual([full.get('src/moved.ts')!.whole, full.get('package-lock.json')!.whole], [3, 3])
})

test('shortens between two words', () => {
  assert.equal(clip('It fits.', 8), 'It fits.')
  assert.equal(clip('The app forgets what you typed', 20), 'The app forgets…')
  assert.equal(clip('x'.repeat(30), 10), `${'x'.repeat(9)}…`)
})
