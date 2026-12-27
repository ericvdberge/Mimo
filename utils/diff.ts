export type DiffLineKind = 'context' | 'add' | 'remove'

export interface DiffLine {
  kind: DiffLineKind
  text: string
  oldNumber?: number
  newNumber?: number
}

export interface DiffFile {
  path: string
  isNew: boolean
  added: number
  removed: number
  hunks: { header: string; lines: DiffLine[] }[]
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
    const range = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/)
    if (range) {
      oldNumber = Number(range[1])
      newNumber = Number(range[2])
      hunk = { header: range[3] ?? '', lines: [] }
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
    } else {
      hunk.lines.push({ kind: 'context', text, oldNumber: oldNumber++, newNumber: newNumber++ })
    }
  }
  return files
}
