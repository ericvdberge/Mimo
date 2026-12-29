import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Progress, SavedWalk } from '#shared/review'
import type { Ownership } from './division'
import type { OpenWalk } from './walks'

/** The last review of each project, by project id, so neither a reload nor a restart loses it. */
const FOLDER = resolve('.data/reviews')
const fileOf = (project: string) => join(FOLDER, `${project}.json`)

interface SavedReview extends SavedWalk {
  /** What the server itself needs to go on with it. */
  own: Omit<OpenWalk, 'project' | 'walk' | 'division'> & { division: [string, Ownership][] }
}

export function readReview(project: string): SavedReview | null {
  if (!existsSync(fileOf(project))) return null
  try {
    const saved = JSON.parse(readFileSync(fileOf(project), 'utf8')) as SavedReview
    if (!saved.walk?.id || !saved.own?.division) return null
    // Reviews from before Azure DevOps only said whether they could go to GitHub.
    for (const pull of [saved.walk.pull, saved.own.pull] as ({ github?: boolean; host?: string } | undefined)[]) {
      if (pull && !pull.host) Object.assign(pull, { host: 'github', canSend: !!pull.github, own: false })
    }
    return saved
  } catch (error) {
    console.warn('The saved review could not be read:', error)
    return null
  }
}

/** Written next to it first, so a crash cannot leave half of one. A walk that was saved before keeps its progress. */
export function saveReview(project: string, review: SavedReview) {
  const before = review.progress ? null : readReview(project)
  const progress = review.progress ?? (before?.walk.id === review.walk.id ? before.progress : null)
  mkdirSync(FOLDER, { recursive: true })
  writeFileSync(`${fileOf(project)}.new`, JSON.stringify({ ...review, progress }), { mode: 0o600 })
  renameSync(`${fileOf(project)}.new`, fileOf(project))
}

/** Another tab may have started a newer review in the meantime. That one stays. */
export function saveProgress(project: string, walk: string, progress: Progress) {
  const saved = readReview(project)
  if (saved?.walk.id === walk) saveReview(project, { ...saved, progress })
}

export function dropReview(project: string, walk?: string) {
  if (!walk || readReview(project)?.walk.id === walk) rmSync(fileOf(project), { force: true })
}
