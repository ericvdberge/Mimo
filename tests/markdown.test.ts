import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseUnifiedDiff } from '../shared/diff.ts'
import { insideProject, passagesOf, renderMarkdown, slugOf, wholeOf } from '../shared/markdown.ts'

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
  const whole = wholeOf(edited!, FILE.join('\n'))!
  assert.deepEqual([...whole.changed], [3, 6])
  const html = renderMarkdown(whole.text, whole.changed)
  assert.match(html, /<h1>Tea<\/h1>/)
  assert.match(html, /<p data-changed="">Old text\.<\/p>/)
  assert.match(html, /<li>one<\/li>/)
  assert.match(html, /<li><span data-changed="">two<\/span>/)
  assert.match(html, /<li>deep<\/li>/)
  assert.match(html, /<p>The end\.<\/p>/)
})

test('a file that has moved on is shown by its passages', () => {
  assert.equal(wholeOf(edited!, ['Something new', ...FILE].join('\n')), null)
  assert.deepEqual(passagesOf(edited!), [
    { text: '# Tea\n\nOld text.', changed: new Set([3]) },
    { text: '- one\n- two\n  - deep', changed: new Set([2]) },
  ])
})

test('windows line endings make no difference', () => {
  assert.ok(wholeOf(edited!, FILE.join('\r\n')))
})

test('settings at the top are not read as text, and do not shift the lines', () => {
  const html = renderMarkdown('---\nname: tea\n---\n# Tea\n\nNew.', new Set([6]))
  assert.match(html, /^<pre><code>name: tea<\/code><\/pre>\n<h1>Tea<\/h1>\n<p data-changed="">New\.<\/p>/)
  assert.match(renderMarkdown('---\nname: <b>\n---\n# Tea', new Set([2])), /^<pre><code data-changed="">name: &lt;b&gt;<\/code><\/pre>\n<h1>Tea/)
})

test('tasks and the alignment of a table are kept', () => {
  const html = renderMarkdown('- [ ] a\n- [x] b\n\n| n |\n| ---: |\n| 1 |', new Set([6]))
  assert.match(html, /☐ a/)
  assert.match(html, /☑ b/)
  assert.match(html, /<tr data-changed="">\s*<td align="right">1/)
})

test('links are followed from the file they are in, and not out of the project', () => {
  assert.equal(insideProject('docs/a b.md', '../img/x%20y.png?raw=1'), 'img/x y.png')
  assert.equal(insideProject('docs/a.md', '/img/x.png'), 'img/x.png')
  assert.equal(insideProject('a.md', '../../../x.png'), 'x.png')
  for (const link of ['https://example.com/x.png', '//example.com/x.png', 'data:image/png;base64,AA', 'javascript:alert(1)']) assert.equal(insideProject('a.md', link), null)
})

test('headings get the names that links use', () => {
  assert.equal(slugOf('What Claude can do, here!'), 'what-claude-can-do-here')
})
