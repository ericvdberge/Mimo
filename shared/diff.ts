import type { DiffSpot } from './artifact'

export type DiffLineKind = 'context' | 'add' | 'remove'

export interface DiffLine {
  kind: DiffLineKind
  text: string
  oldNumber?: number
  newNumber?: number
}

export interface DiffFile {
  path: string
  /** What it was called before, if it was moved. */
  from?: string
  isNew: boolean
  added: number
  removed: number
  /** `follows` when there is nothing between this one and the one before it. */
  hunks: { header: string; follows: boolean; lines: DiffLine[] }[]
}

/** Files that are written to be read as a page, not as code. */
export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path)

/** Ticks a task in markdown, such as `- [ ] water the fern`, or takes the tick away. Null if this line is not a task. */
export function setTask(line: string, done: boolean) {
  const task = /^([\s>]*(?:(?:[-*+]|\d+[.)])\s+)+\[)[ x](\]\s.*)$/is.exec(line)
  return task && `${task[1]}${done ? 'x' : ' '}${task[2]}`
}

/** Reads the output of `git diff`. Covers edits, additions and deletions of text files. */
export function parseUnifiedDiff(patch: string): DiffFile[] {
  const files: DiffFile[] = []
  let file: DiffFile | undefined
  let hunk: DiffFile['hunks'][number] | undefined
  let oldNumber = 0
  let newNumber = 0

  for (const raw of patch.replace(/\n$/, '').split('\n')) {
    if (raw.startsWith('diff --git ')) {
      file = { path: raw.split(' b/').at(-1) ?? raw, isNew: false, added: 0, removed: 0, hunks: [] }
      hunk = undefined
      files.push(file)
      continue
    }
    if (!file) continue
    if (raw.startsWith('new file mode')) {
      file.isNew = true
      continue
    }
    if (!hunk && raw.startsWith('rename from ')) {
      file.from = raw.slice('rename from '.length)
      continue
    }
    const range = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/)
    if (range) {
      const follows = !!hunk && Number(range[2]) === newNumber
      oldNumber = Number(range[1])
      newNumber = Number(range[2])
      hunk = { header: range[3] ?? '', follows, lines: [] }
      file.hunks.push(hunk)
      continue
    }
    if (!hunk || raw.startsWith('\\')) continue
    const text = raw.slice(1)
    if (raw.startsWith('+')) {
      file.added++
      hunk.lines.push({ kind: 'add', text, newNumber: newNumber++ })
    } else if (raw.startsWith('-')) {
      file.removed++
      hunk.lines.push({ kind: 'remove', text, oldNumber: oldNumber++ })
    } else if (raw.startsWith('~')) {
      // New, but for another part of a walk. Here it is only what stands around it.
      hunk.lines.push({ kind: 'context', text, newNumber: newNumber++ })
    } else {
      hunk.lines.push({ kind: 'context', text, oldNumber: oldNumber++, newNumber: newNumber++ })
    }
  }
  return files
}

/** Names a line, so it can be found again once the code around it has changed. */
export function spotOf(file: DiffFile, line: DiffLine): DiffSpot {
  const removed = line.kind === 'remove'
  return { file: file.path, line: (removed ? line.oldNumber : line.newNumber)!, removed, code: line.text.trim(), above: aboveOf(file, line) }
}

/** The line before it. A lone `}` looks like any other, but what stands above it does not. */
function aboveOf(file: DiffFile, line: DiffLine) {
  const other = line.kind === 'remove' ? 'add' : 'remove'
  const lines = file.hunks.flatMap(hunk => hunk.lines).filter(({ kind }) => kind !== other)
  return lines[lines.indexOf(line) - 1]?.text.trim()
}

/**
 * Finds the line a comment belongs to. Changes move code around, so the same
 * code counts for more than the number, and more still with the same line above
 * it. If that code is gone, the line now in its place will do.
 */
export function findSpot(file: DiffFile, spot: DiffSpot) {
  const code = spot.now ?? spot.code
  const number = (line: DiffLine) => (spot.removed ? line.oldNumber : line.newNumber)
  const distance = (line: DiffLine) => Math.abs(number(line)! - spot.line)
  const lines = file.hunks.flatMap(hunk => hunk.lines).filter(line => number(line) !== undefined)
  const same = lines.filter(line => line.text.trim() === code)
  const sure = same.filter(line => aboveOf(file, line) === spot.above)
  const [line] = (sure.length ? sure : same.length ? same : lines).toSorted((a, b) => distance(a) - distance(b))
  return line && { line, number: number(line)!, rewritten: !same.length }
}

/** Moves a spot along with its code. Call it after every change, or it loses track. */
export function followSpot(files: DiffFile[], spot: DiffSpot) {
  const file = files.find(({ path }) => path === spot.file)
  const found = file && findSpot(file, spot)
  if (!found) return
  spot.line = found.number
  spot.above = aboveOf(file, found.line)
  if (found.rewritten) spot.now = found.line.text.trim()
}
