export const ARTIFACT_TYPES = [
  'video',
  'git-diff',
  'screenshot',
  'test-results',
  'review',
  'live-preview',
  'activity',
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
}

export interface ScreenshotData {
  src: string
  alt: string
  width: number
  height: number
}

export type TestStatus = 'passed' | 'failed' | 'skipped'

export interface TestCase {
  name: string
  status: TestStatus
  ms: number
  error?: string
}

export interface TestResultsData {
  command: string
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
  status: ReviewStatus
  /** What was said about it, oldest first. */
  messages: { by: 'you' | 'mimo'; text: string }[]
  /** The panel with the changes it was placed on. Mimo keeps that one up to date. */
  diff?: string
  /** Its place in the queue. The lowest goes first. */
  turn?: number
  /** What it was before it went into the queue, in case you take it out again. */
  before?: ReviewStatus
}

export interface ReviewData {
  comments: ReviewComment[]
}

export interface LivePreviewData {
  src: string
  /** What the address line shows. */
  label: string
}

export interface ActivityData {
  steps: { label: string; detail?: string; status: 'done' | 'active' | 'queued'; time?: string }[]
}

export type VideoArtifact = ArtifactBase<'video', VideoData>
export type GitDiffArtifact = ArtifactBase<'git-diff', GitDiffData>
export type ScreenshotArtifact = ArtifactBase<'screenshot', ScreenshotData>
export type TestResultsArtifact = ArtifactBase<'test-results', TestResultsData>
export type ReviewArtifact = ArtifactBase<'review', ReviewData>
export type LivePreviewArtifact = ArtifactBase<'live-preview', LivePreviewData>
export type ActivityArtifact = ArtifactBase<'activity', ActivityData>

export type Artifact =
  | VideoArtifact
  | GitDiffArtifact
  | ScreenshotArtifact
  | TestResultsArtifact
  | ReviewArtifact
  | LivePreviewArtifact
  | ActivityArtifact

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
