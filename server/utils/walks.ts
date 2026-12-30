import { randomUUID } from 'node:crypto'
import { findSpot, parseUnifiedDiff, spotOf } from '#shared/diff'
import type { PartUpdate } from '#shared/companion'
import type { Focus, OutgoingComment, SavedWalk, Scene, Walk, WalkNote, WalkPart } from '#shared/review'
import { carryOver, type ChangedFile, type Claim, clip, divide, type Division, fillGaps, isChange, linesOf, partsIn, patchOf, readChanges } from './division'
import type { PlacedComment } from './finishing'
import { findPullRequest, mainBranch, type PullRequest } from './github'
import type { Project } from './project'
import { readReview, saveReview } from './reviews'

/** Changes that Claude opened to read, before it has divided them. */
export interface Reading {
  name: string
  pull?: PullRequest
  /** The commit it is compared with, and the last one it consists of. */
  base: string
  head: string
  /** True when it is what the folder holds, uncommitted work included. */
  live: boolean
  files: ChangedFile[]
  /** How many lines of each file Claude has seen. */
  seen: Map<string, number>
  /** True once a division was refused. That happens only once. */
  sentBack?: boolean
}

export interface OpenWalk extends Omit<Reading, 'seen' | 'sentBack'> {
  /** What was handed over. Its parts are kept up to date. */
  walk: Walk
  project: Project
  division: Division
  /** The files of each part, in the order to read them. */
  order: string[][]
}

/** The last thing Claude opened in each project. */
const readings = new WeakMap<Project, Reading>()
/** Everything handed over since the app started, by id. */
const walks = new Map<string, OpenWalk>()

/** What Claude is reading now. */
export function openReading(project: Project) {
  const reading = readings.get(project)
  if (!reading) throw new Error('No changes are open. Start with open_changes.')
  return reading
}
export const findWalk = (id: string) => walks.get(id)

const headOf = async (project: Project) => (await project.git('rev-parse', 'HEAD')).trim()

/** Both sides of a pull request, as git knows them here. */
export interface Sides { base: string; head: string }

/** A pull request that was fetched some other way. The project folder stays as it is. */
async function betweenSides(project: Project, number: number, sides: Sides): Promise<PullRequest> {
  const commit = async (ref: string) => (await project.git('rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`).catch(() => { throw new Error(`There is no ${ref} here. Fetch it with git first.`) })).trim()
  const [target, head] = [await commit(sides.base), await commit(sides.head)]
  return { number, title: '', body: '', author: '', url: '', head, base: (await project.git('merge-base', target, head)).trim() }
}

/** Opens a pull request, or everything on this branch that is not in the main one. `sides` is for one that has to be fetched in the project's own way. */
export async function openChanges(project: Project, number?: number, sides?: Sides): Promise<Reading> {
  const here = await headOf(project)
  let reading: Omit<Reading, 'files' | 'seen' | 'sentBack'>
  if (number) {
    const pull = await (sides ? betweenSides(project, number, sides) : findPullRequest(project, number).catch((error) => {
      throw new Error(`${error instanceof Error ? error.message : error}\nFind out from the project how to get pull requests here, fetch both sides of this one with git, and call this again with head and base.`)
    }))
    reading = { name: `PR ${number}`, pull, base: pull.base, head: pull.head, live: pull.head === here }
  }
  else {
    const main = await mainBranch(project)
    const base = main ? (await project.git('merge-base', main, 'HEAD')).trim() : here
    const branch = (await project.git('branch', '--show-current')).trim()
    reading = { name: branch || here.slice(0, 7), base, head: here, live: true }
  }
  const files = readChanges(await project.compare(reading.base, reading.live ? undefined : reading.head))
  if (!files.length) throw new Error('There is nothing to review: no changes were found.')
  const open = { ...reading, files, seen: new Map<string, number>() }
  readings.set(project, open)
  return open
}

/** Whether the folder still holds these changes. Someone may have switched branches in the meantime. */
export async function isLive(walk: { live: boolean; head: string; project: Project }) {
  return walk.live && walk.project.git('merge-base', '--is-ancestor', walk.head, 'HEAD').then(() => true, () => false)
}

// Reading -------------------------------------------------------------------

/** About how much Claude can take in with one answer from a tool. */
const PAGE = 45_000

const hasLines = (file: ChangedFile) => !file.unread && linesOf(file).some(isChange)

function describe(file: ChangedFile) {
  const about = [
    file.from ? `was ${file.from}` : file.status !== 'changed' && file.status,
    file.unread ? `${file.unread}, not shown` : !hasLines(file) && 'nothing changed inside',
  ].filter(Boolean).join(', ')
  return `- ${file.path} (+${file.added} -${file.removed}${about && `, ${about}`})`
}

/** The list of files, for a start. */
export function overviewOf({ files }: Reading) {
  const lines = files.reduce((sum, file) => sum + file.added + file.removed, 0)
  return `${files.length} changed files, ${lines} changed lines:\n${files.map(describe).join('\n')}`
}

export const unreadFiles = ({ files, seen }: Reading) => files.filter(file => hasLines(file) && (seen.get(file.path) ?? 0) < linesOf(file).length)

/**
 * The next page of the changes. The number in front of a line is its place in
 * the diff of that file, not in the file itself: that way every line has one,
 * also those that were taken out.
 */
export function readOn(reading: Reading, path?: string, from = 1) {
  const one = path && reading.files.find(file => file.path === path)
  if (path && !one) throw new Error(`${path} is not one of the changed files.`)
  if (one && !hasLines(one)) return `${describe(one)}\nThere are no lines to read in this one.`
  const out: string[] = []
  let size = 0
  for (const file of one ? [one] : unreadFiles(reading)) {
    const lines = linesOf(file)
    let n = one ? from : (reading.seen.get(file.path) ?? 0) + 1
    if (n > lines.length || size > PAGE) break
    out.push(`\n=== ${file.path}${n > 1 ? `, from ${n}` : ''}`)
    const titles = new Map<number, string>()
    let start = 1
    for (const hunk of file.hunks) {
      titles.set(start, `@@ ${hunk.title}`.trim())
      start += hunk.lines.length
    }
    for (; n <= lines.length && size <= PAGE; n++) {
      const title = titles.get(n)
      const line = `${n}${lines[n - 1]![0]} ${lines[n - 1]!.slice(1, 400)}`
      if (title) out.push(title)
      out.push(line)
      size += line.length + (title?.length ?? 0) + 2
    }
    reading.seen.set(file.path, Math.max(reading.seen.get(file.path) ?? 0, n - 1))
  }
  const left = unreadFiles(reading)
  out.push('', left.length ? `Not everything has been read. Still to come: ${left.map(file => file.path).join(', ')}.` : 'That was everything.')
  return out.join('\n').trim()
}

/** A whole file as it is in changes that are not in the folder. */
export async function readFileIn({ head }: Pick<Reading, 'head'>, project: Project, path: string, from = 1) {
  const local = project.local(path)
  if (!local) throw new Error('Only files inside the project are available here.')
  const lines = (await project.git('show', `${head}:./${local}`)).split('\n')
  let size = 0
  const shown = lines.slice(from - 1).filter(line => (size += Math.min(line.length, 400) + 1) <= PAGE).map(line => line.slice(0, 400))
  const last = from - 1 + shown.length
  return `${shown.join('\n')}${last < lines.length ? `\n\nThis goes on at line ${last + 1} of ${lines.length}.` : ''}`
}

// Going through it ----------------------------------------------------------

export interface PartPlan {
  title: string
  goal: string
  focus: Focus
  changes: Claim[]
  notes: { file: string; line: number; title: string; text: string }[]
}

/**
 * Divides what was read into parts. Every changed line ends up in exactly one.
 * Where the plan is not quite right this puts it right by itself, and `adjusted`
 * says how. Making Claude do all of it again takes minutes, and shows nothing.
 */
export function startWalk(project: Project, projectId: string, reading: Reading, plan: { before: Scene; after: Scene; parts: PartPlan[] }, rest: { title: string; goal: string }) {
  const unread = unreadFiles(reading)
  if (unread.length) throw new Error(`Nothing was handed over yet, because you have not read all of it: ${unread.map(file => file.path).join(', ')}. Go on with read_changes, and then try again.`)
  const { files } = reading
  const divided = divide(files, plan.parts.map(part => part.changes))
  const { division, parts: from, left } = fillGaps(files, divided.division, plan.parts.length)
  // With this much left over it says too little about the changes. That is worth one more try, but only one.
  const all = files.filter(file => !file.unread).reduce((sum, file) => sum + file.added + file.removed, 0)
  if (left > all / 4 && !reading.sentBack) {
    reading.sentBack = true
    throw new Error(`Nothing was handed over yet, because too much is in no part. Put this right and try again:\n${divided.problems.map(problem => `- ${problem}`).join('\n')}`)
  }
  const adjusted = [...divided.problems]

  const planned = from.map((n): Omit<PartPlan, 'notes'> => plan.parts[n - 1] ?? { ...rest, focus: 2, changes: [] })
  const order = planned.map((part, i) => filesIn(files, division, i + 1, part.changes.map(({ file }) => file)))
  const parts = planned.map(({ title, goal, focus }, i): WalkPart => ({ title: clip(title, 48), goal: clip(goal, 140), focus, ...contentsOf(files, division, i + 1, order[i]!) }))
  const shown = parts.map(part => parseUnifiedDiff(part.patch))
  const notes = plan.parts.flatMap(({ notes }, i) => notes.flatMap((note): WalkNote[] => {
    const whole = files.find(({ path }) => path === note.file)
    const line = whole && numbered(whole)[note.line - 1]
    // The part it was written for comes first, but it may turn out to be in another one.
    const own = from.indexOf(i + 1)
    for (const at of [...new Set([own, ...parts.keys()])]) {
      const file = shown[at]?.find(({ path }) => path === note.file)
      const match = line && file?.hunks.flatMap(hunk => hunk.lines).find(({ kind, oldNumber, newNumber }) => kind === line.kind && oldNumber === line.old && newNumber === line.new)
      if (file && match) return [{ ...spotOf(file, match), part: at + 1, title: clip(note.title, 60), text: note.text }]
    }
    adjusted.push(`The note “${note.title}” is on line ${note.line} of ${note.file}, which is not in any part, so they do not see it. Tell them what it says.`)
    return []
  }))

  const id = randomUUID()
  const { name, pull, base, head, live } = reading
  const walk: Walk = {
    id,
    name,
    isDemo: false,
    project: projectId,
    pull: pull && { number: pull.number, title: pull.title, url: pull.url },
    live,
    files: files.length,
    before: fit(plan.before),
    after: fit(plan.after),
    parts,
    notes,
  }
  const open = { name, pull, base, head, live, files, project, division, order, walk }
  walks.set(id, open)
  keepWalk(open)
  return { walk, adjusted }
}

const fit = ({ line, steps }: Scene): Scene => ({ line: clip(line, 90), steps: steps.map(step => ({ ...step, who: clip(step.who, 24), does: clip(step.does, 48) })) })

// Finishing it ---------------------------------------------------------------

/** Finds the lines the comments are about in the pull request itself: here they may have been rewritten since. */
export async function placeComments({ project, base, head }: OpenWalk, comments: OutgoingComment[]) {
  const files = parseUnifiedDiff(await project.compare(base, head))
  // The project may be one folder of a larger repository.
  const prefix = (await project.git('rev-parse', '--show-prefix')).trim()
  return comments.map(({ id, file: path, text, removed, ...spot }): PlacedComment => {
    const file = files.find(file => file.path === path)
    const found = file && findSpot(file, { ...spot, removed, file: path, now: undefined })
    const at = found && !found.rewritten ? { line: found.number, removed } : {}
    return { id, file: prefix + path, text, code: spot.code, ...at }
  })
}

// Keeping it -----------------------------------------------------------------

/** Writes down a walk, so it is still there after a restart. Without it you can go on too, so a full disk is no reason to stop. */
function keepWalk(open: OpenWalk) {
  const { project: _, walk, division, ...own } = open
  try {
    saveReview(walk.project!, { walk, own: { ...own, division: [...division] }, progress: null })
  } catch (error) {
    console.warn('The review could not be saved:', error)
  }
}

/** The last walk in a project and how far you were, also when the app was restarted since. */
export function lastWalk(project: Project, projectId: string): SavedWalk | null {
  const saved = readReview(projectId)
  if (!saved) return null
  const { walk, own, progress } = saved
  if (!walks.has(walk.id)) walks.set(walk.id, { ...own, division: new Map(own.division), walk, project })
  return { walk: walks.get(walk.id)!.walk, progress }
}

/** A walk in this project. After a restart it is only on disk, until someone asks for it. */
export function walkIn(project: Project, projectId: string, id: string) {
  if (!walks.has(id)) lastWalk(project, projectId)
  const walk = walks.get(id)
  return walk?.project === project ? walk : undefined
}

/** Something was fixed for a comment on `part`. with the numbers they have in the old and the new file. */
function numbered(file: ChangedFile) {
  return file.hunks.flatMap((hunk) => {
    let [old, now] = [hunk.old, hunk.new]
    return hunk.lines.map((line) => {
      if (line[0] === '+') return { kind: 'add' as const, old: undefined, new: now++ }
      if (line[0] === '-') return { kind: 'remove' as const, old: old++, new: undefined }
      return { kind: 'context' as const, old: old++, new: now++ }
    })
  })
}

/** The files a part has something in, with the ones it was planned around first. */
function filesIn(files: ChangedFile[], division: Division, part: number, planned: string[]) {
  const mine = files.map(({ path }) => path).filter(path => partsIn(division, path).has(part))
  return [...new Set([...planned.filter(path => mine.includes(path)), ...mine])]
}

function contentsOf(files: ChangedFile[], division: Division, id: number, order: string[]): PartUpdate {
  const unread = files.flatMap(({ path, unread: why, added, removed }) => (why && order.includes(path) ? [[path, { why, added, removed }] as const] : []))
  return { id, files: order, patch: patchOf(files, division, id, order), unread: Object.fromEntries(unread) }
}

/** Something was fixed for a comment on `part`. Returns every part that looks different now. */
export async function refresh(walk: OpenWalk, part: number): Promise<PartUpdate[]> {
  const contents = () => walk.order.map((order, i) => contentsOf(walk.files, walk.division, i + 1, order))
  const before = contents()
  const files = readChanges(await walk.project.compare(walk.base))
  walk.division = carryOver(walk.files, walk.division, files, part)
  walk.files = files
  walk.order = walk.order.map((order, i) => filesIn(files, walk.division, i + 1, order))
  const changed = contents().filter((now, i) => now.patch !== before[i]!.patch)
  for (const part of changed) Object.assign(walk.walk.parts.find(({ id }) => id === part.id)!, part)
  keepWalk(walk)
  return changed
}
