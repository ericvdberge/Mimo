import type { DiffSpot, ReviewComment } from './artifact'

/** What a step in a scene looks like. */
export const SCENE_ICONS = ['person', 'screen', 'button', 'message', 'code', 'server', 'database', 'file', 'queue', 'check', 'lock', 'clock', 'network', 'robot', 'test'] as const
export type SceneIcon = (typeof SCENE_ICONS)[number]

/** One moment in the story of a change: what happens, step by step. */
export interface Scene {
  /** What it comes down to, in one plain sentence. */
  line: string
  steps: {
    icon: SceneIcon
    /** The person or part that does it. */
    who: string
    does: string
    /** Here it goes wrong, so the steps after this one are never reached. */
    trouble?: boolean
  }[]
}

/** 3 read closely, 2 walk through, 1 skim. */
export type Focus = 1 | 2 | 3

/** One functional change, with only the lines that belong to it. */
export interface WalkPart {
  id: number
  title: string
  goal: string
  focus: Focus
  /** In the order to read them. */
  files: string[]
  patch: string
  /** Files with nothing to read, or far too much, and how many lines that is about. */
  unread: Record<string, { why: 'generated' | 'binary'; added: number; removed: number }>
}

/** Something Mimo noticed while reading. */
export interface WalkNote extends DiffSpot {
  part: number
  title: string
  text: string
}

/** Where a pull request lives. */
export type Host = 'github' | 'azure'

/**
 * How a review ends: as a draft you still submit yourself, approved, or waiting for
 * the author. Every host has its own way of saying that, and a draft only exists on GitHub.
 */
export const ENDINGS = ['draft', 'approve', 'wait'] as const
export type Ending = (typeof ENDINGS)[number]

/** A set of changes to go through together, part by part. */
export interface Walk {
  id: string
  /** Such as “PR 5”, or the name of a branch. */
  name: string
  isDemo: boolean
  project?: string
  /** The pull request it is about. `canSend` is true when you are logged in there, `own` when you cannot judge it because it is yours. */
  pull?: { number: number; title: string; url: string; host: Host; canSend: boolean; own?: boolean }
  /** True when this is what the project folder holds now, so Mimo can change it. */
  live: boolean
  files: number
  before: Scene
  after: Scene
  parts: WalkPart[]
  notes: WalkNote[]
}

/** A comment on its way to the pull request. */
export interface OutgoingComment extends DiffSpot {
  text: string
}

/** How far you are with a walk. The page keeps this, and the server saves it. */
export interface Progress {
  seen: number[]
  fresh: Record<number, string[]>
  shown: boolean
  sent?: string
  ending?: Ending
  comments: ReviewComment[]
  /** The conversation it came from, so Mimo still knows what it read. */
  session?: string
}

/** What is saved of a walk. Without progress, the page has not picked it up yet. */
export interface SavedWalk { walk: Walk; progress: Progress | null }
