import MarkdownIt from 'markdown-it'
import type { DiffFile } from './diff'

const reader = new MarkdownIt({ html: true, linkify: true })

/**
 * Turns markdown into HTML, and marks what was written on the `changed` lines,
 * counted from 1. HTML inside the markdown comes along as it is, so none of this
 * is safe to put on a page before it has been cleaned.
 */
export function renderMarkdown(text: string, changed: ReadonlySet<number> = new Set()) {
  // Settings at the top of a file are not part of the text. As a block of code they take up just as many lines.
  const tokens = reader.parse(text.replace(/^---[ \t]*\r?\n([^]*?\n)---[ \t]*(?=\r?\n|$)/, '```\n$1```'), {})
  for (const [i, token] of tokens.entries()) {
    // The alignment of a table cell. Styles are cleaned away, so it needs an attribute.
    const align = /^text-align:(\w+)$/.exec(String(token.attrGet('style') ?? ''))?.[1]
    if (align) token.attrs = [['align', align]]
    // The text of a short list item gets an element too, or there is nothing to mark.
    if (token.type.startsWith('paragraph_')) token.hidden = false
    const first = tokens[i - 2]?.type === 'list_item_open' && token.children?.[0]
    const task = first && /^\[([ x])\]\s+(.*)/i.exec(first.content)
    // Only a mark with the line it is on. The page makes a real checkbox of it, once the rest is cleaned.
    if (task) Object.assign(first, { type: 'html_inline', content: `<span data-task="${token.map![0] + 1}"${task[1] === ' ' ? '' : ' data-done=""'}></span> ${reader.utils.escapeHtml(task[2]!)}` })
    if (!token.map || !['paragraph_open', 'heading_open', 'tr_open', 'fence', 'code_block'].includes(token.type)) continue
    const [from, to] = token.map
    if ([...changed].some(line => line > from && line <= to)) token.attrSet('data-changed', '')
  }
  return reader.renderer.render(tokens, reader.options, {})
}

/**
 * The text of a file with the changes of this diff in it, and which lines are new.
 * Without `text`, or when that has moved on since, it is only what the diff shows.
 */
export function textOf(file: DiffFile, text: string | null) {
  const hunks = file.hunks.map(hunk => hunk.lines.filter(({ kind }) => kind !== 'remove'))
  const lines = text?.split('\n')
  const whole = !!lines && hunks.flat().every(line => lines[line.newNumber! - 1]?.trimEnd() === line.text.trimEnd())
  if (whole) return { whole, text: text!, changed: new Set(hunks.flat().filter(({ kind }) => kind === 'add').map(line => line.newNumber!)) }
  const gap = ['', '---', ''].map(text => ({ kind: 'context', text }))
  const shown = hunks.flatMap((hunk, i) => (i && !file.hunks[i]!.follows ? [...gap, ...hunk] : hunk))
  return { whole, text: shown.map(({ text }) => text).join('\n'), changed: new Set(shown.flatMap(({ kind }, i) => (kind === 'add' ? [i + 1] : []))) }
}

const BASE = 'http://project.invalid/'

/** Where a link inside a file of the project leads, from the top of the project. Null if that is somewhere else. */
export function insideProject(from: string, link: string) {
  const base = BASE + from.split('/').map(encodeURIComponent).join('/')
  if (!URL.canParse(link, base)) return null
  const url = new URL(link, base)
  if (!url.href.startsWith(BASE)) return null
  try {
    return decodeURIComponent(url.pathname.slice(1))
  } catch {
    return null
  }
}
