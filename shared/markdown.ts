import MarkdownIt from 'markdown-it'
import type { DiffFile } from './diff'

const reader = new MarkdownIt({ html: true, linkify: true })

/** The name a heading has in links to it, the way GitHub makes them. */
export const slugOf = (heading: string) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-')

/**
 * Turns markdown into HTML, and marks what was written on the `changed` lines,
 * counted from 1. HTML inside the markdown comes along as it is, so none of this
 * is safe to put on a page before it has been cleaned.
 */
export function renderMarkdown(text: string, changed: ReadonlySet<number> = new Set()) {
  const { front, body, skipped } = split(text)
  const isChanged = (from: number, to: number) => {
    for (let line = from + 1; line <= to; line++) if (changed.has(line + skipped)) return true
    return false
  }
  const env = {}
  const tokens = reader.parse(body, env)
  for (const [i, token] of tokens.entries()) {
    // The alignment of a table cell. Styles are cleaned away, so it needs an attribute.
    const align = /^text-align:(\w+)$/.exec(String(token.attrGet('style') ?? ''))?.[1]
    if (align) token.attrs = [['align', align]]
    if (token.type === 'inline' && tokens[i - 2]?.type === 'list_item_open') tick(token)
    if (!token.map || !isChanged(token.map[0], token.map[1])) continue
    if (['heading_open', 'tr_open', 'fence', 'code_block', 'hr'].includes(token.type) || (token.type === 'paragraph_open' && !token.hidden)) token.attrSet('data-changed', '')
    // The text of a short list item has no element of its own, and the item also holds the ones below it.
    else if (token.type === 'inline' && tokens[i - 1]?.hidden) wrap(token)
  }
  const head = front === null ? '' : `<pre><code${isChanged(-skipped, 0) ? ' data-changed=""' : ''}>${reader.utils.escapeHtml(front)}</code></pre>\n`
  return head + reader.renderer.render(tokens, reader.options, env)
}

type Token = ReturnType<typeof reader.parse>[number]

function html(token: Token, content: string) {
  const piece = new (token.constructor as new (type: string, tag: string, nesting: 0) => Token)('html_inline', '', 0)
  piece.content = content
  return piece
}

function wrap(token: Token) {
  token.children = [html(token, '<span data-changed="">'), ...token.children ?? [], html(token, '</span>')]
}

/** A task in a list: `[ ]` or `[x]`. */
function tick(token: Token) {
  const first = token.children?.[0]
  const box = first?.type === 'text' && /^\[([ x])\]\s+/i.exec(first.content)
  if (box) first.content = `${box[1] === ' ' ? '☐' : '☑'} ${first.content.slice(box[0].length)}`
}

/** Settings at the top of a file, between two lines of dashes, are not part of the text. */
function split(text: string) {
  const [all, front] = /^---[ \t]*\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text) ?? []
  if (all === undefined) return { front: null, body: text, skipped: 0 }
  return { front: front!, body: text.slice(all.length), skipped: all.split('\n').length - 1 }
}

/** A stretch of a file as it is now, and which of its lines are new. */
export interface Passage { text: string; changed: Set<number> }

const nowIn = (lines: DiffFile['hunks'][number]['lines']) => lines.filter(({ kind }) => kind !== 'remove')

/** What the diff itself shows of the file. For a new file that is all of it, otherwise only what is around the changes. */
export function passagesOf(file: DiffFile): Passage[] {
  const passages: { text: string; kind: string }[][] = []
  for (const hunk of file.hunks) {
    if (!hunk.follows || !passages.length) passages.push([])
    passages.at(-1)!.push(...nowIn(hunk.lines))
  }
  return passages.filter(lines => lines.length).map(lines => ({
    text: lines.map(({ text }) => text).join('\n'),
    changed: new Set(lines.flatMap(({ kind }, i) => (kind === 'add' ? [i + 1] : []))),
  }))
}

/** The whole file with the changes of this diff in it, or null if it has moved on since the diff was made. */
export function wholeOf(file: DiffFile, text: string): Passage | null {
  const lines = text.split('\n')
  const shown = file.hunks.flatMap(hunk => nowIn(hunk.lines))
  if (shown.some(line => lines[line.newNumber! - 1]?.trimEnd() !== line.text.trimEnd())) return null
  return { text, changed: new Set(shown.flatMap(({ kind, newNumber }) => (kind === 'add' ? [newNumber!] : []))) }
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
