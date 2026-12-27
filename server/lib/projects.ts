import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import type { FolderListing, ProjectInfo } from '~/services/companion/types'
import { Project } from './project'

/** The folders someone opened. Only their paths are kept, nothing from inside them. */
const LIST = resolve('.data/projects.json')
/** Projects in use since the app started. Each keeps its own app running, so going back to one is instant. */
const inUse = new Map<string, Project>()

const idOf = (root: string) => createHash('sha256').update(root).digest('hex').slice(0, 16)

function remembered(): string[] {
  try {
    return z.array(z.string()).parse(JSON.parse(readFileSync(LIST, 'utf8')))
  } catch {
    return []
  }
}

/** Written next to the list first, so a crash cannot leave half of one. */
function remember(folders: string[]) {
  mkdirSync(dirname(LIST), { recursive: true })
  writeFileSync(`${LIST}.new`, JSON.stringify(folders, null, 2))
  renameSync(`${LIST}.new`, LIST)
}

/** The project from `.env`, or the practice project. It is always on the list. */
const configured = () => useRuntimeConfig().companionProject || '.playground'

function load(folder: string) {
  const root = realpathSync(resolve(folder))
  const id = idOf(root)
  const project = inUse.get(id) ?? new Project(root)
  inUse.set(id, project)
  return { id, project }
}

/** Paths are easier to recognise with `~` for the home folder. */
function shorten(path: string) {
  const inside = relative(homedir(), path)
  return inside && !inside.startsWith('..') && !isAbsolute(inside) ? join('~', inside) : path
}

function known() {
  const found = new Map<string, { info: ProjectInfo; project: Project }>()
  for (const [index, folder] of [configured(), ...remembered()].entries()) {
    // It may be on a disk that is not connected right now, so it stays on the list.
    if (!existsSync(folder)) continue
    try {
      const { id, project } = load(folder)
      if (!found.has(id)) found.set(id, { project, info: { id, name: project.name, folder: shorten(project.root), fixed: index === 0 } })
    } catch (error) {
      console.warn(`Skipped the project in ${folder}:`, error)
    }
  }
  return found
}

export const listProjects = () => [...known().values()].map(({ info }) => info)

/** Only folders that someone opened can be worked in. */
export const findProject = (id: string) => known().get(id)?.project

/** Follows what someone typed or picked to a folder that is really there. */
function toFolder(path: string) {
  const full = path === '~' || /^~[\\/]/.test(path) ? join(homedir(), path.slice(1)) : path
  const missing = () => createError({ statusCode: 404, statusMessage: 'No such folder' })
  if (!isAbsolute(full)) throw missing()
  try {
    const root = realpathSync(full)
    if (statSync(root).isDirectory()) return root
  } catch (error) {
    if (isRefusal(error)) throw createError({ statusCode: 403, statusMessage: 'Not allowed to open that folder' })
  }
  throw missing()
}

const isRefusal = (error: unknown) => ['EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')

export function addProject(path: string): ProjectInfo {
  const root = toFolder(path)
  // Claude may change everything in a project, so a folder with someone's whole life in it is not one.
  const home = relative(root, realpathSync(homedir()))
  if (!home.startsWith('..') && !isAbsolute(home)) throw createError({ statusCode: 409, statusMessage: 'That folder holds the whole home folder' })
  let id: string
  try {
    id = load(root).id
  } catch {
    throw createError({ statusCode: 422, statusMessage: 'The atelier.json in that folder is not valid' })
  }
  if (!known().has(id)) remember([...remembered(), root])
  return known().get(id)!.info
}

/** Takes it off the list and stops its app. The folder itself is left alone. */
export function forgetProject(id: string) {
  remember(remembered().filter(folder => !existsSync(folder) || idOf(realpathSync(folder)) !== id))
  if (known().has(id)) return
  inUse.get(id)?.stop()
  inUse.delete(id)
}

/** What gives a folder away as a project. */
const SIGNS = ['.git', 'package.json', 'atelier.json']

/** The folders inside a folder. A browser never tells a page where a folder is, so the page looks around through this. */
export async function listFolders(path: string): Promise<FolderListing> {
  const root = toFolder(path)
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => {
    throw createError({ statusCode: isRefusal(error) ? 403 : 404, statusMessage: 'That folder cannot be read' })
  })
  const folders = entries
    .filter(entry => !entry.name.startsWith('.') && entry.name !== 'node_modules')
    .map(entry => ({ entry, path: join(root, entry.name) }))
    .filter(({ entry, path }) => entry.isDirectory() || (entry.isSymbolicLink() && statSync(path, { throwIfNoEntry: false })?.isDirectory()))
    .map(({ entry, path }) => ({ name: entry.name, path, project: SIGNS.some(sign => existsSync(join(path, sign))) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const parent = dirname(root)
  return { path: root, name: basename(root) || root, parent: parent === root ? null : parent, folders }
}

export function stopProjects() {
  for (const project of inUse.values()) project.stop()
}
