/**
 * Divides a diff into parts by line, not by file: a file that serves three
 * purposes shows up in three parts, each time with only the lines that matter
 * there. Every changed line is in exactly one part, so nothing goes unseen.
 */

export interface ChangedFile {
  path: string
  status: 'added' | 'deleted' | 'moved' | 'changed'
  /** What it was called before. */
  from?: string
  /** What git prints above the first hunk. */
  head: string[]
  hunks: { old: number; new: number; title: string; lines: string[] }[]
  added: number
  removed: number
  /** Set when there is nothing in it to read line by line. */
  unread?: 'generated' | 'binary'
}

/** Which part each line of a file belongs to. 0 for the lines around a change, which belong to nobody. */
export interface Ownership {
  lines: number[]
  /** The part that has the file itself, for files that were only moved or cannot be read. */
  whole: number
}
export type Division = Map<string, Ownership>

export interface Claim {
  file: string
  /** Such as `12-40, 55`. Left out, it is whatever nobody else asked for. */
  lines?: string
}

/** Written by a tool, not by a person. */
const GENERATED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|composer\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum)$|\.min\.(js|css)$|\.map$|\.snap$/

export const isChange = (line: string) => line[0] === '+' || line[0] === '-'
const isBlank = (line: string) => !line.slice(1).trim()
export const linesOf = (file: ChangedFile) => file.hunks.flatMap(hunk => hunk.lines)

/** Reads what `git diff` prints. */
export function readChanges(raw: string): ChangedFile[] {
  const files: ChangedFile[] = []
  let file: ChangedFile | undefined
  let hunk: ChangedFile['hunks'][number] | undefined
  for (const line of raw.replace(/\n$/, '').split('\n')) {
    if (line.startsWith('diff --git ')) {
      // Both halves are the same path, except after a move, which says so further on.
      const half = (line.length - 'diff --git '.length - 1) / 2
      file = { path: line.slice(-half + 2), status: 'changed', head: [line], hunks: [], added: 0, removed: 0 }
      hunk = undefined
      files.push(file)
      continue
    }
    if (!file) continue
    const range = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/)
    if (range) {
      hunk = { old: Number(range[1]), new: Number(range[2]), title: range[3] ?? '', lines: [] }
      file.hunks.push(hunk)
    }
    else if (!hunk) {
      file.head.push(line)
      if (line.startsWith('new file')) file.status = 'added'
      else if (line.startsWith('deleted file')) file.status = 'deleted'
      else if (line.startsWith('rename from ')) Object.assign(file, { status: 'moved', from: line.slice('rename from '.length) })
      else if (line.startsWith('rename to ')) file.path = line.slice('rename to '.length)
      else if (line.startsWith('Binary files ') || line === 'GIT binary patch') file.unread = 'binary'
    }
    // “No newline at end of file” is about the line before it, and nobody reviews that.
    else if (!line.startsWith('\\')) {
      hunk.lines.push(line || ' ')
      if (line[0] === '+') file.added++
      if (line[0] === '-') file.removed++
    }
  }
  for (const file of files) if (GENERATED.test(file.path)) file.unread = 'generated'
  return files
}

/** `[3, 4, 5, 9]` as `3-5, 9`. */
function ranges(numbers: number[]) {
  const runs: [number, number][] = []
  for (const n of numbers) {
    const last = runs.at(-1)
    if (last && n === last[1] + 1) last[1] = n
    else runs.push([n, n])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')
}

/**
 * Gives every changed line to the part that asked for it. `problems` says what
 * is missing, asked for twice, or not there at all, in words Claude can act on.
 */
export function divide(files: ChangedFile[], parts: Claim[][]) {
  const division: Division = new Map(files.map(file => [file.path, { lines: linesOf(file).map(() => 0), whole: 0 }]))
  const byPath = new Map(files.map(file => [file.path, file]))
  const problems: string[] = []
  const rest: { part: number; file: ChangedFile }[] = []

  for (const [index, claims] of parts.entries()) {
    const part = index + 1
    for (const claim of claims) {
      const file = byPath.get(claim.file)
      if (!file) {
        problems.push(`Part ${part}: ${claim.file} is not one of the changed files.`)
        continue
      }
      const mine = division.get(file.path)!
      const readable = !file.unread && file.added + file.removed > 0
      if (!readable) {
        if (mine.whole && mine.whole !== part) problems.push(`${file.path} is in part ${mine.whole} and in part ${part}. It has no lines to divide, so it can only be in one.`)
        mine.whole ||= part
        continue
      }
      if (!claim.lines?.trim()) {
        rest.push({ part, file })
        continue
      }
      const all = linesOf(file)
      const twice: number[] = []
      for (const piece of claim.lines.split(',').map(piece => piece.trim()).filter(Boolean)) {
        const [, a, b = a] = piece.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/) ?? []
        const [first, last] = [Number(a), Number(b)]
        if (!a || first < 1 || last > all.length || first > last) {
          problems.push(`Part ${part}: “${piece}” does not exist in ${file.path}. Its lines are numbered 1 to ${all.length}.`)
          continue
        }
        for (let n = first; n <= last; n++) {
          if (!isChange(all[n - 1]!)) continue
          const owner = mine.lines[n - 1]
          if (owner && owner !== part) twice.push(n)
          else mine.lines[n - 1] = part
        }
      }
      if (twice.length) problems.push(`${file.path}: ${ranges(twice)} ${twice.length === 1 ? 'is' : 'are'} in part ${part}, but also in an earlier part.`)
    }
  }

  // Only now is it clear what is left of a file.
  const taken = new Map<ChangedFile, number>()
  for (const { part, file } of rest) {
    const other = taken.get(file)
    if (other && other !== part) problems.push(`${file.path} is in part ${other} and in part ${part}, both without lines. Say which lines go where.`)
    if (other) continue
    taken.set(file, part)
    const mine = division.get(file.path)!
    linesOf(file).forEach((line, i) => { if (isChange(line)) mine.lines[i] ||= part })
  }

  for (const file of files) {
    const mine = division.get(file.path)!
    const all = linesOf(file)
    if (file.unread || !all.some(isChange)) {
      if (!mine.whole) problems.push(`${file.path} is in no part yet.`)
      continue
    }
    adoptBlanks(all, mine.lines)
    const left = all.flatMap((line, i) => (isChange(line) && !mine.lines[i] ? [i + 1] : []))
    if (left.length) problems.push(`${file.path}: ${ranges(left)} ${left.length === 1 ? 'is' : 'are'} in no part yet.`)
  }
  for (const [index] of parts.entries()) {
    const part = index + 1
    if (![...division.values()].some(({ lines, whole }) => whole === part || lines.includes(part))) problems.push(`Part ${part} has no changes in it.`)
  }
  return { division, problems }
}

/**
 * Finds a place for whatever `divide` left over, so a review never waits for a
 * perfect division. Lines go along with the only part their file is in. If that
 * does not say enough, they form a part of their own at the end. Parts without
 * changes go. `parts` has the number each one had before, 0 for the one that was
 * added, and `left` is how many lines ended up in that one.
 */
export function fillGaps(files: ChangedFile[], division: Division, count: number) {
  const extra = count + 1
  let left = 0
  const settled: Division = new Map(files.map((file) => {
    const { lines, whole } = division.get(file.path)!
    const all = linesOf(file)
    if (file.unread || !all.some(isChange)) return [file.path, { lines, whole: whole || extra }]
    const mine = partsIn(division, file.path)
    const home = mine.size === 1 ? [...mine][0]! : extra
    return [file.path, { whole, lines: lines.map((owner, i) => {
      if (owner || !isChange(all[i]!)) return owner
      if (home === extra) left++
      return home
    }) }]
  }))
  const used = new Set(files.flatMap(file => [...partsIn(settled, file.path)]))
  const kept = Array.from({ length: extra }, (_, i) => i + 1).filter(part => used.has(part))
  const now = (part: number) => kept.indexOf(part) + 1
  for (const mine of settled.values()) Object.assign(mine, { whole: now(mine.whole), lines: mine.lines.map(now) })
  return { division: settled, parts: kept.map(part => (part === extra ? 0 : part)), left }
}

/** Shortens a text that does not fit, between two words where it can. */
export function clip(text: string, max: number) {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${cut.slice(0, space > max / 2 ? space : undefined).replace(/[\s,.;:]+$/, '')}…`
}

/** An empty line between two pieces of code goes with its neighbour. Asking about those would be petty. */
function adoptBlanks(all: string[], owners: number[]) {
  const isLoose = (i: number) => isChange(all[i]!) && !owners[i] && isBlank(all[i]!)
  for (let i = 1; i < all.length; i++) if (isLoose(i)) owners[i] = owners[i - 1]!
  for (let i = all.length - 2; i >= 0; i--) if (isLoose(i)) owners[i] = owners[i + 1]!
}

/** How many unchanged lines to show around a change, like git does. */
const AROUND = 3

/**
 * The diff of one part: its own lines and what is around them. A new line of
 * another part can be around them too. It is not up for review here, so it gets
 * a `~`, and reads like any other line that was there already. What another
 * part took out is left out, and the next piece simply follows on.
 */
export function patchOf(files: ChangedFile[], division: Division, part: number, order: string[] = []) {
  const place = (path: string) => (order.includes(path) ? order.indexOf(path) : order.length)
  return files
    .filter(file => partsIn(division, file.path).has(part))
    .toSorted((a, b) => place(a.path) - place(b.path))
    .map((file) => {
      const { lines: owners, whole } = division.get(file.path)!
      const out = [...file.head]
      if (whole === part || file.unread) return `${out.join('\n')}\n`
      let i = 0
      for (const hunk of file.hunks) {
        const shown = near(hunk.lines, owners.slice(i, i + hunk.lines.length), part)
        i += hunk.lines.length
        let [old, now] = [hunk.old, hunk.new]
        let piece: { old: number; now: number; lines: string[] } | null = null
        const close = () => {
          if (!piece) return
          const count = (without: string) => piece!.lines.filter(line => !without.includes(line[0]!)).length
          out.push(`@@ -${piece.old},${count('+~')} +${piece.now},${count('-')} @@${hunk.title && ` ${hunk.title}`}`, ...piece.lines)
          piece = null
        }
        for (const [at, line] of hunk.lines.entries()) {
          if (shown[at]) (piece ??= { old, now, lines: [] }).lines.push(isChange(line) && owners[i - hunk.lines.length + at] !== part ? `~${line.slice(1)}` : line)
          else close()
          if (line[0] !== '+') old++
          if (line[0] !== '-') now++
        }
        close()
      }
      return `${out.join('\n')}\n`
    })
    .join('')
}

/** Its own lines, and the ones close to them that are in the file now. */
function near(lines: string[], owners: number[], part: number) {
  const shown = owners.map(owner => owner === part)
  for (const step of [1, -1]) {
    let left = 0
    for (let i = step > 0 ? 0 : lines.length - 1; i >= 0 && i < lines.length; i += step) {
      if (owners[i] === part) left = AROUND
      else if (lines[i]![0] !== '-' && left-- > 0) shown[i] = true
    }
  }
  return shown
}

export function partsIn(division: Division, path: string) {
  const mine = division.get(path)
  return new Set(mine ? [mine.whole, ...mine.lines].filter(Boolean) : [])
}

/**
 * The changes are different now, because something was fixed along the way.
 * Lines that were there already stay in their part. New ones go to `part`.
 */
export function carryOver(before: ChangedFile[], division: Division, after: ChangedFile[], part: number): Division {
  const old = new Map(before.map(file => [file.path, file]))
  return new Map(after.map((file) => {
    const all = linesOf(file)
    const readable = !file.unread && all.some(isChange)
    const known = old.get(file.path)
    const mine = known && division.get(known.path)
    if (!readable) return [file.path, { lines: all.map(() => 0), whole: mine?.whole || mine?.lines.find(Boolean) || part }]
    const was = known ? linesOf(known).flatMap((line, i) => (isChange(line) ? [{ line, owner: mine!.lines[i]! || mine!.whole }] : [])) : []
    const owners = align(was.map(({ line }) => line), all.filter(isChange)).map(i => (i === null ? part : was[i]!.owner || part))
    let next = 0
    return [file.path, { lines: all.map(line => (isChange(line) ? owners[next++]! : 0)), whole: 0 }]
  }))
}

/** For each new line, which old one it is, or null. The longest way to match them up without crossing. */
function align(old: string[], now: string[]): (number | null)[] {
  const match: (number | null)[] = now.map(() => null)
  let start = 0
  while (start < old.length && start < now.length && old[start] === now[start]) match[start] = start++
  let [a, b] = [old.length, now.length]
  while (a > start && b > start && old[a - 1] === now[b - 1]) match[--b] = --a
  const [rows, columns] = [a - start, b - start]
  if (!rows || !columns) return match
  // A rewrite this large is not worth the memory. Same text in the same order will do.
  if (rows * columns > 20_000_000) {
    let from = start
    for (let j = start; j < b; j++) {
      const at = old.indexOf(now[j]!, from)
      if (at >= 0 && at < a) [match[j], from] = [at, at + 1]
    }
    return match
  }
  const width = columns + 1
  const longest = new Uint32Array((rows + 1) * width)
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = columns - 1; j >= 0; j--) {
      longest[i * width + j] = old[start + i] === now[start + j]
        ? longest[(i + 1) * width + j + 1]! + 1
        : Math.max(longest[(i + 1) * width + j]!, longest[i * width + j + 1]!)
    }
  }
  for (let i = 0, j = 0; i < rows && j < columns;) {
    if (old[start + i] === now[start + j]) match[start + j++] = start + i++
    else if (longest[(i + 1) * width + j]! >= longest[i * width + j + 1]!) i++
    else j++
  }
  return match
}
