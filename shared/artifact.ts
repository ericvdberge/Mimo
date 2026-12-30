import type { Scene } from './review'

export const ARTIFACT_TYPES = [
  'video',
  'git-diff',
  'screenshot',
  'test-results',
  'review',
  'live-preview',
  'activity',
  'story',
  'parts',
] as const

export type ArtifactType = (typeof ARTIFACT_TYPES)[number]

interface ArtifactBase<T extends ArtifactType, D> {
  id: string
  type: T
  title: string
  /** One short line of context, shown next to the title. */
  detail?: string
  /** True for sample content. The panel labels it so nobody mistakes it for real output. */
  isDemo: boolean
  /** The project it belongs to, by id. Samples belong to none. */
  project?: string
  data: D
}

export interface VideoData {
  /** In order of preference; the browser plays the first one it can. */
  sources: { src: string; type: string }[]
  poster?: string
  chapters: { at: number; label: string }[]
  /** Seconds to skip at the beginning, such as a page still loading. */
  start?: number
}

export interface GitDiffData {
  branch: string
  message: string
  /** A plain unified diff, exactly as `git diff` prints it. */
  patch: string
  /** Set when this is one part of the changes you are going through together. */
  part?: PartRef
}

/** One part of a walk. The walk itself is in `useWalkStore`. */
export interface PartRef { walk: string; id: number }

export interface ScreenshotData {
  src: string
  alt: string
  width: number
  height: number
}

/** `waiting` and `running` are only for a plan that is being carried out. */
export type TestStatus = 'passed' | 'failed' | 'skipped' | 'waiting' | 'running'

export interface TestCase {
  name: string
  status: TestStatus
  ms: number
  error?: string
  /** What should happen, for a step of a plan. */
  expect?: string
  /** What Mimo saw when it did. */
  note?: string
}

export interface TestResultsData {
  command: string
  /** Set when these are the steps Mimo goes through in the browser, instead of tests in the code. */
  plan?: boolean
  suites: { file: string; cases: TestCase[] }[]
}

/** `open` is up to you, `queued` waits until Mimo has a moment. */
export type ReviewStatus = 'open' | 'queued' | 'working' | 'fixed'

/** Where a comment belongs in a diff. */
export interface DiffSpot {
  file: string
  line: number
  /** True when it is about a line that was taken out, so `line` counts in the old file. */
  removed?: boolean
  /** The code it is about. */
  code?: string
  /** The code on the line above it, to tell lines apart that look the same. */
  above?: string
  /** What stands in its place, if that line has been rewritten since. */
  now?: string
}

export interface ReviewComment extends DiffSpot {
  id: string
  /** A few words that say what it is about. Only Mimo's own have one. */
  title?: string
  status: ReviewStatus
  /** What was said about it, oldest first. */
  messages: { by: 'you' | 'mimo'; text: string }[]
  /** The panel with the changes it was placed on. Mimo keeps that one up to date. */
  diff?: string
  /** Set when it is about changes you are going through together. */
  part?: PartRef
  /** True once it is with the pull request. */
  sent?: boolean
  /** Its place in the queue. The lowest goes first. */
  turn?: number
  /** What it was before it went into the queue, in case you take it out again. */
  before?: ReviewStatus
}

export interface ReviewData {
  comments: ReviewComment[]
  /** The walk these belong to. The panel then shows what is left of it. */
  walk?: string
}

export interface LivePreviewData {
  src: string
  /** What the address line shows. */
  label: string
}

export interface ActivityData {
  steps: { label: string; detail?: string; status: 'done' | 'active' | 'queued'; time?: string }[]
}

/** What a set of changes is about, as a short film: how it was, and how it is now. */
export interface StoryData { walk: string; before: Scene; after: Scene }

/** The parts a set of changes consists of. */
export interface PartsData { walk: string }

export type VideoArtifact = ArtifactBase<'video', VideoData>
export type GitDiffArtifact = ArtifactBase<'git-diff', GitDiffData>
export type ScreenshotArtifact = ArtifactBase<'screenshot', ScreenshotData>
export type TestResultsArtifact = ArtifactBase<'test-results', TestResultsData>
export type ReviewArtifact = ArtifactBase<'review', ReviewData>
export type LivePreviewArtifact = ArtifactBase<'live-preview', LivePreviewData>
export type ActivityArtifact = ArtifactBase<'activity', ActivityData>

export type StoryArtifact = ArtifactBase<'story', StoryData>
export type PartsArtifact = ArtifactBase<'parts', PartsData>

export type Artifact =
  | VideoArtifact
  | GitDiffArtifact
  | ScreenshotArtifact
  | TestResultsArtifact
  | ReviewArtifact
  | LivePreviewArtifact
  | ActivityArtifact
  | StoryArtifact
  | PartsArtifact

/** Where a panel lives: beside the mascot, or wherever the user dragged it. */
export type PanelDock = 'right' | 'left' | 'free'

export interface OpenPanel {
  id: string
  dock: PanelDock
  expanded: boolean
  /** Paint order among free panels. Higher is closer. */
  order: number
  phase: 'entering' | 'open' | 'leaving'
}
