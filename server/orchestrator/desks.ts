import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'
import { COLORS, type DeskInfo, type DeskWork, type Taken } from '#shared/desk'
import { Project } from '../utils/project'
import { findProject, listProjects } from '../utils/projects'
import { dropReview } from '../utils/reviews'
import { isKept, stopTurn } from '../utils/turns'
import { closeWindow } from '../utils/window'
import { catchUp, changedAtHome, changedInCopy, lendPackages, makeCopy, removeCopy, takeOver, workOf } from './copies'

/** The jobs that have a Mimo of their own. What a job is about, nobody here needs to know. */
const LIST = resolve('.data/desks.json')

const Desk = z.object({
  id: z.string(),
  color: z.enum(COLORS),
  title: z.string(),
  /** The id of the project it is a copy of. */
  project: z.string(),
  copy: z.object({ top: z.string(), from: z.string(), root: z.string(), branch: z.string(), base: z.string() }),
  session: z.string().optional(),
  turn: z.string().optional(),
})
type Desk = z.infer<typeof Desk>

let desks: Map<string, Desk> | undefined
/** Their folders in use, each with its own running app. */
const inUse = new Map<string, Project>()
/** Copies that are still being set up. */
const settingUp = new Map<string, Promise<void>>()
/** What is being done to the copies. One thing at a time, or two could take over into the same folder at once. */
let last: Promise<unknown> = Promise.resolve()

function all() {
  if (desks) return desks
  let saved: Desk[] = []
  try {
    saved = z.array(Desk).parse(JSON.parse(readFileSync(LIST, 'utf8')))
  } catch { /* There is no list yet. */ }
  return (desks = new Map(saved.map(desk => [desk.id, desk])))
}

function save() {
  mkdirSync(dirname(LIST), { recursive: true })
  writeFileSync(`${LIST}.new`, JSON.stringify([...all().values()], null, 2))
  renameSync(`${LIST}.new`, LIST)
}

function oneByOne<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work, work)
  last = mine.catch(() => {})
  return mine
}

function get(id: string) {
  const desk = all().get(id)
  if (!desk || !existsSync(desk.copy.top)) throw createError({ statusCode: 404, statusMessage: 'That job is gone' })
  return desk
}

/** Everything that is still there. A copy that was removed by hand, or whose project is not at hand, is left out. */
export function listDesks(): DeskInfo[] {
  const projects = new Map(listProjects().map(project => [project.id, project]))
  return [...all().values()].flatMap(({ id, color, title, project, copy, session, turn }) => {
    const home = projects.get(project)
    return home && existsSync(copy.top) ? [{ id, color, title, project: home, session, turn: turn && isKept(turn) ? turn : undefined }] : []
  })
}

export const hasDesks = (project: string) => listDesks().some(desk => desk.project.id === project)

/** Where a request is about: a project, or the copy of one that a job works in. */
export function findPlace(id: string) {
  const desk = all().get(id)
  if (!desk) return findProject(id)
  const home = findProject(desk.project)
  if (!home || !existsSync(desk.copy.root)) return
  if (!inUse.has(id)) inUse.set(id, new Project(desk.copy.root, home.root))
  return inUse.get(id)
}

/** Gives a job a Mimo and a copy of the project. */
export const openDesk = (projectId: string, title: string) => oneByOne(async (): Promise<DeskInfo> => {
  const project = findProject(projectId)
  if (!project) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })
  // Green is the one in their own folder. A colour whose copy is gone is free again.
  const taken = new Set([...all().values()].filter(({ copy }) => existsSync(copy.top)).map(({ color }) => color))
  const color = COLORS.slice(1).find(color => !taken.has(color))
  if (!color) throw createError({ statusCode: 409, statusMessage: 'Every Mimo has a job already' })
  const id = randomUUID()
  await project.git('rev-parse', '--verify', 'HEAD').catch(() => {
    throw createError({ statusCode: 422, statusMessage: 'That folder has no git repository with a commit in it' })
  })
  const copy = await makeCopy(project.root, id, title).catch((error) => {
    console.warn('Could not make a copy:', error)
    throw createError({ statusCode: 507, statusMessage: 'Git could not make a copy' })
  })
  for (const old of [...all().values()]) if (old.color === color) all().delete(old.id)
  all().set(id, { id, color, title, project: projectId, copy })
  save()
  const place = findPlace(id)!
  if (!project.setup) lendPackages(copy)
  else settingUp.set(id, place.setUp().catch(error => console.warn('The copy could not be set up:', error)).finally(() => settingUp.delete(id)))
  return listDesks().find(desk => desk.id === id)!
})

/** Resolves once there is something to work with, or says that there is nothing to wait for. */
export const beingSetUp = (id: string) => settingUp.get(id)

/** Keeps what a page needs to go on with this job after a reload. */
export function note(id: string, what: Pick<Desk, 'session'> | Pick<Desk, 'turn'>) {
  const desk = all().get(id)
  if (!desk) return
  Object.assign(desk, what)
  save()
}
export const isDesk = (id: string) => all().has(id)

/** What there is to take over, and who else is in the same files. */
export const lookAt = (id: string) => oneByOne(async (): Promise<DeskWork> => {
  const { copy } = get(id)
  const work = await workOf(copy)
  const mine = new Set(work.files.map(({ path }) => path))
  if (!mine.size) return { ...work, branch: copy.branch, alsoIn: [] }
  const others = [...all().values()].filter(desk => desk.id !== id && desk.copy.from === copy.from && existsSync(desk.copy.top))
  const alsoIn = await Promise.all([
    changedAtHome(copy).then(files => ({ who: COLORS[0], files })),
    ...others.map(async ({ color, copy }) => ({ who: color, files: await changedInCopy(copy) })),
  ])
  return {
    ...work,
    branch: copy.branch,
    alsoIn: alsoIn.map(({ who, files }) => ({ who, files: files.filter(file => mine.has(file)) })).filter(({ files }) => files.length),
  }
})

export const takeWork = (id: string) => oneByOne(async (): Promise<Taken> => {
  const desk = get(id)
  const { files, clashes, base } = await takeOver(id, desk.copy)
  desk.copy.base = base
  save()
  return { files, clashes }
})

export const bringUpToDate = (id: string) => oneByOne(async (): Promise<Taken> => {
  const desk = get(id)
  const { clashes, base } = await catchUp(id, desk.copy)
  desk.copy.base = base
  save()
  return { files: [], clashes }
})

/** Ends a job. Whatever was not taken over is gone. */
export const closeDesk = (id: string) => oneByOne(async () => {
  const desk = all().get(id)
  if (!desk) return
  if (desk.turn) stopTurn(desk.turn)
  await settingUp.get(id)
  inUse.get(id)?.stop()
  inUse.delete(id)
  await closeWindow(id)
  await removeCopy(id, desk.copy)
  dropReview(id)
  all().delete(id)
  save()
})

export function stopDesks() {
  for (const project of inUse.values()) project.stop()
}
