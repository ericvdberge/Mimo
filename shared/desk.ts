import type { ProjectInfo } from './companion'

/** One Mimo per job, each in its own colour. Green is the one that works in your own folder. */
export const COLORS = ['green', 'pink', 'blue', 'yellow', 'purple'] as const
export type Color = typeof COLORS[number]

/** How it is going with one of them, at a glance. */
export type Mood = 'asks' | 'works' | 'shows' | 'done' | 'failed' | 'rest'

/** A job with a Mimo of its own, which works in its own copy of a project. */
export interface DeskInfo {
  id: string
  color: Color
  title: string
  /** The project it is a copy of. */
  project: ProjectInfo
  /** The conversation so far, to go on with. */
  session?: string
  /** The last thing it was asked, if the page can still hear how that went. */
  turn?: string
}

/** What is different in a copy, and not in your own folder yet. */
export interface DeskWork {
  branch: string
  files: { path: string; added: number; removed: number }[]
  patch: string
  /** Who else changed some of the same files: another Mimo, or you, in your own folder. */
  alsoIn: { who: Color; files: string[] }[]
}

/** `clashes` are the files where both changed the same lines. Nothing was taken over then. */
export interface Taken { files: string[]; clashes: string[] }

/** The first words of a request, short enough to go under a Mimo. */
export function titleOf(text: string, most = 38) {
  const line = text.trim().split(/\n|(?<=[.!?])\s/)[0]!.replace(/[.!?]+$/, '')
  if (line.length <= most) return line
  const cut = line.slice(0, most)
  return `${cut.slice(0, cut.lastIndexOf(' ') > most / 2 ? cut.lastIndexOf(' ') : most).trimEnd()}…`
}
