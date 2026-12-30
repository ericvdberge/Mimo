import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseUnifiedDiff, setTask } from '../shared/diff.ts'
import { insideProject, renderMarkdown, textOf } from '../shared/markdown.ts'

const FILE = ['# Tea', '', 'Old text.', '', '- one', '- two', '  - deep', '', 'The end.']
const [edited] = parseUnifiedDiff(`diff --git a/tea.md b/tea.md
--- a/tea.md
+++ b/tea.md
@@ -1,3 +1,3 @@
 # Tea
 
-Older text.
+Old text.
@@ -5,2 +5,3 @@
 - one
+- two
   - deep
`)

test('only what was written on a changed line is marked', () => {
  const whole = textOf(edited!, FILE.join('\n'))
  assert.ok(whole.whole)
  assert.deepEqual([...whole.changed], [3, 6])
  const html = renderMarkdown(whole.text, whole.changed)
  assert.match(html, /<h1>Tea<\/h1>/)
  assert.match(html, /<p data-changed="">Old text\.<\/p>/)
  assert.match(html, /<li>\s*<p>one<\/p>/)
  assert.match(html, /<li>\s*<p data-changed="">two<\/p>/)
  assert.match(html, /<li>\s*<p>deep<\/p>/)
  assert.match(html, /<p>The end\.<\/p>/)
})

test('a file that has moved on is shown by what the diff has of it', () => {
  const passages = { whole: false, text: '# Tea\n\nOld text.\n\n---\n\n- one\n- two\n  - deep', changed: new Set([3, 8]) }
  assert.deepEqual(textOf(edited!, ['Something new', ...FILE].join('\n')), passages)
  assert.deepEqual(textOf(edited!, null), passages)
})

test('windows line endings make no difference', () => {
  assert.ok(textOf(edited!, FILE.join('\r\n')).whole)
})

test('settings at the top are not read as text, and do not shift the lines', () => {
  const html = renderMarkdown('---\nname: <b>\n---\n# Tea\n\nNew.', new Set([6]))
  assert.match(html, /^<pre><code>name: &lt;b&gt;\n<\/code><\/pre>\n<h1>Tea<\/h1>\n<p data-changed="">New\.<\/p>/)
})

test('tasks and the alignment of a table are kept', () => {
  const html = renderMarkdown('- [ ] a\n- [x] b\n\n| n |\n| ---: |\n| 1 |', new Set([6]))
  assert.match(html, /<span data-task="1"><\/span> a/)
  assert.match(html, /<span data-task="2" data-done=""><\/span> b/)
  assert.match(html, /<tr data-changed="">\s*<td align="right">1/)
})

test('links are followed from the file they are in, and not out of the project', () => {
  assert.equal(insideProject('docs/a b.md', '../img/x%20y.png?raw=1'), 'img/x y.png')
  assert.equal(insideProject('docs/a.md', '/img/x.png'), 'img/x.png')
  assert.equal(insideProject('a.md', '../../../x.png'), 'x.png')
  for (const link of ['https://example.com/x.png', '//example.com/x.png', 'data:image/png;base64,AA', 'javascript:alert(1)']) assert.equal(insideProject('a.md', link), null)
})

test('only the box of a task changes', () => {
  assert.equal(setTask('  - [ ] water [x] fern\r', true), '  - [x] water [x] fern\r')
  assert.equal(setTask('> 1. [X] done', false), '> 1. [ ] done')
  for (const line of ['no task [ ] here', '- [link](a)', '']) assert.equal(setTask(line, true), null)
  assert.match(renderMarkdown('- [ ] <b> & c'), /<\/span> /)
})
