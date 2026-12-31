import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { DeskWork } from '#shared/desk'
import { LONG_PATHS } from '../utils/long-paths'

/** A second checkout of someone's repository, with a branch of its own. */
export interface Copy {
  /** The top of the copy, and of the repository it came from. */
  top: string
  from: string
  /** The project inside the copy. It can be one folder of a larger repository. */
  root: string
  branch: string
  /** What the copy and their own folder last had in common. Everything after that is new work. */
  base: string
}

/**
 * Outside their project, and outside this app too, or tools would find the packages of the wrong one.
 * As short as it can be: a copy with longer paths than the project itself may not fit on Windows.
 */
const folderOf = (id: string) => join(homedir(), '.mimo', id.slice(0, 8))
/** Keeps git from cleaning up a base that is on no branch. */
const refOf = (id: string) => `refs/mimo/${id}`

/** Whatever someone has set for themselves, a patch has to come out the same. */
const PLAIN = ['-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false']
const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames']
/** Commits that only help with merging. They never end up on a branch. */
const NOBODY = { GIT_AUTHOR_NAME: 'Mimo', GIT_AUTHOR_EMAIL: 'mimo@localhost', GIT_COMMITTER_NAME: 'Mimo', GIT_COMMITTER_EMAIL: 'mimo@localhost' }

function git(cwd: string, args: string[], { env = {}, input, fine = [] }: { env?: Record<string, string>; input?: string; fine?: number[] } = {}) {
  return new Promise<string>((done, fail) => {
    // Latin1 keeps every byte as it is, so a patch survives whatever is in it.
    const run = execFile('git', args, { cwd, encoding: 'latin1', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, env: { ...process.env, ...LONG_PATHS, GIT_TERMINAL_PROMPT: '0', ...env } }, (error, out) => {
      if (error && !fine.includes(error.code as number)) fail(error)
      else done(out)
    })
    run.stdin?.on('error', () => {})
    run.stdin?.end(input, 'latin1')
  })
}
const line = async (cwd: string, ...args: string[]) => readable((await git(cwd, args)).trim())
const readable = (text: string) => Buffer.from(text, 'latin1').toString('utf8')

/** Makes a copy that starts at the last commit. */
export async function makeCopy(root: string, id: string, name: string): Promise<Copy> {
  const from = await line(root, 'rev-parse', '--show-toplevel')
  const inside = await line(root, 'rev-parse', '--show-prefix')
  const base = await line(root, 'rev-parse', '--verify', 'HEAD')
  const top = folderOf(id)
  const words = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30).replace(/-$/, '')
  const branch = `mimo/${[words, id.slice(0, 4)].filter(Boolean).join('-')}`
  mkdirSync(dirname(top), { recursive: true })
  try {
    await git(from, ['worktree', 'add', '--quiet', '-b', branch, top, base])
    await git(from, ['update-ref', refOf(id), base])
    return { top, from, root: resolve(top, inside), branch, base }
  } catch (error) {
    await removeCopy(id, { top, from, branch }).catch(() => {})
    throw error
  }
}

/** Throws the copy away, with everything in it. */
export async function removeCopy(id: string, { top, from, branch }: Pick<Copy, 'top' | 'from' | 'branch'>) {
  // The links go first, so that nothing follows them into the packages of the project itself.
  for (const folder of packagesIn(top)) unlinkPackages(folder)
  rmSync(top, { recursive: true, force: true, maxRetries: 3 })
  if (!existsSync(from)) return
  await git(from, ['worktree', 'prune'])
  await git(from, ['branch', '--quiet', '-D', branch], { fine: [1] })
  await git(from, ['update-ref', '-d', refOf(id)])
}

/** Lends the installed packages to a copy. Git leaves them out, and installing them again takes long. */
export function lendPackages({ top, from, root }: Copy) {
  for (const place of new Set(['', root.slice(top.length + 1)])) {
    const theirs = join(from, place, 'node_modules')
    const mine = join(top, place, 'node_modules')
    if (!existsSync(theirs) || existsSync(mine)) continue
    // A real folder with links in it: tools keep a cache in there, and that should not be shared.
    mkdirSync(mine)
    for (const entry of readdirSync(theirs, { withFileTypes: true })) {
      if (['.vite', '.cache', '.vitest'].includes(entry.name)) continue
      const target = join(theirs, entry.name)
      if (entry.isFile()) copyFileSync(target, join(mine, entry.name))
      else symlinkSync(target, join(mine, entry.name), 'junction')
    }
  }
}

const packagesIn = (top: string) => existsSync(top)
  ? [top, ...foldersIn(top), ...foldersIn(top).flatMap(foldersIn)].map(folder => join(folder, 'node_modules')).filter(existsSync)
  : []
const foldersIn = (folder: string) => readdirSync(folder, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git').map(entry => join(folder, entry.name))

function unlinkPackages(folder: string) {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name)
    if (lstatSync(path).isSymbolicLink()) rmSync(path)
  }
}

/** Everything in a folder as it is right now, new files included, without touching what they had staged. */
async function snapshot(top: string, base: string) {
  const index = join(tmpdir(), `mimo-index-${randomUUID()}`)
  const env = { GIT_INDEX_FILE: index }
  try {
    const theirs = resolve(top, await line(top, 'rev-parse', '--git-path', 'index'))
    if (existsSync(theirs)) copyFileSync(theirs, index)
    await git(top, ['add', '--all'], { env })
    const tree = (await git(top, ['write-tree'], { env })).trim()
    return (await git(top, ['commit-tree', tree, '-p', base, '-m', 'Mimo'], { env: NOBODY })).trim()
  } finally {
    rmSync(index, { force: true })
    rmSync(`${index}.lock`, { force: true })
  }
}

/** Changes a folder from one snapshot into another. All of it or, if a file was changed meanwhile, nothing. */
async function turnInto(top: string, now: string, then: string) {
  const patch = await git(top, [...PLAIN, ...DIFF, '--binary', '--full-index', now, then])
  if (patch) await git(top, ['apply', '--whitespace=nowarn', '-'], { input: patch })
}

const changed = async (top: string, from: string, to: string) =>
  readable(await git(top, [...PLAIN, ...DIFF, '--name-only', '-z', from, to])).split('\0').filter(Boolean)

/** The files that are different in their own folder since the copy last had the same. */
export const changedAtHome = async ({ from, base }: Copy) => changed(from, base, await snapshot(from, base))
export const changedInCopy = async ({ top, base }: Copy) => changed(top, base, await snapshot(top, base))

/** What there is to take over. */
export async function workOf({ top, base }: Copy): Promise<Omit<DeskWork, 'alsoIn' | 'branch'>> {
  const now = await snapshot(top, base)
  const files = readable(await git(top, [...PLAIN, ...DIFF, '--numstat', '-z', base, now])).split('\0').filter(Boolean).map((row) => {
    const [added, removed, ...path] = row.split('\t')
    return { path: path.join('\t'), added: Number(added) || 0, removed: Number(removed) || 0 }
  })
  return { files, patch: readable(await git(top, [...PLAIN, ...DIFF, base, now])) }
}

/** Puts both together, the way git would merge two branches. */
async function together({ top, from, base }: Copy) {
  const [home, copy] = await Promise.all([snapshot(from, base), snapshot(top, base)])
  // Exits with 1 when both changed the same lines.
  const out = await git(from, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', home, copy], { fine: [1] })
  const [tree, ...clashes] = readable(out).split('\0').filter(Boolean)
  return { home, copy, tree: tree!, clashes: [...new Set(clashes)] }
}

/** Puts the work of a copy in their own folder, next to whatever they changed there. Nothing is staged or committed. */
export async function takeOver(id: string, it: Copy) {
  const { home, copy, tree, clashes } = await together(it)
  if (clashes.length) return { files: [], clashes, base: it.base }
  const files = await changed(it.from, home, tree)
  await turnInto(it.from, home, tree)
  await git(it.from, ['update-ref', refOf(id), copy])
  return { files, clashes, base: copy }
}

/** Brings what changed in their own folder to the copy. Where both changed the same lines, both versions are in the file, marked the way git does. */
export async function catchUp(id: string, it: Copy) {
  const { home, copy, tree, clashes } = await together(it)
  await turnInto(it.top, copy, tree)
  await git(it.from, ['update-ref', refOf(id), home])
  return { clashes, base: home }
}
