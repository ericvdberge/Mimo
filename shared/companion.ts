import type { Artifact, ReviewComment } from './artifact'
import type { DeskInfo } from './desk'
import type { MascotState } from './mascot'
import type { Ending, OutgoingComment, Walk, WalkPart } from './review'

export interface Attachment {
  id: string
  name: string
  size: number
  file: File
}

export interface ChatMessage {
  id: number
  role: 'user' | 'companion'
  text: string
  spoken: boolean
}

export interface CompanionRequest {
  text: string
  attachments: Attachment[]
  /** True when the words came in through the microphone. */
  spoken: boolean
  /** The language of the page, two letters. */
  language: string
  /** Set when this is about a comment on the changes. `files` are the ones in that diff. */
  comment?: ReviewComment & { files: string[] }
  /** Set when you are done with a review. The comments go along. */
  finish?: { walk: string; ending: Ending; comments: OutgoingComment[] }
}

/** `always` also covers what is like it, for the rest of the conversation. */
export const ANSWERS = ['yes', 'always', 'no'] as const
export type Answer = typeof ANSWERS[number]

/** Something that only happens if you say so: running a command, or working on a site where you may be logged in. */
export interface Question {
  id: string
  kind: 'command' | 'site'
  /** The command, or the address. */
  what: string
  /** What it is for, in a few words. */
  why?: string
  /** What `always` would cover, such as `gh pr` or `test.example.com`. Without it, that is not on offer. */
  always?: string
}

/** A folder on this machine that Mimo works in. */
export interface ProjectInfo {
  id: string
  name: string
  /** Where it is, for showing. */
  folder: string
  /** Set in `.env`, so it cannot be taken off the list. */
  fixed: boolean
}

/** What `GET /api/projects/folders` reports. */
export interface FolderListing {
  path: string
  name: string
  /** One folder up, or null at the top of a disk. */
  parent: string | null
  /** `project` marks the ones that look like a project. */
  folders: { name: string; path: string; project: boolean }[]
}

/** What `GET /api/companion` reports. */
export interface CompanionStatus {
  companion: 'claude' | 'demo'
  /** The projects it can work in. The first one is where it starts. */
  projects: ProjectInfo[]
  /** The jobs that have a Mimo of their own. */
  desks: DeskInfo[]
  /** Whether speech is installed on this machine. */
  voice: boolean
  /** Whether it can recognize hands. */
  gestures: boolean
}

/**
 * Everything a backend can make happen on stage. The demo controls dispatch
 * these same events, so whatever works there works for a real agent too.
 */
export type CompanionEvent =
  | { type: 'state'; state: MascotState }
  | { type: 'say'; text: string }
  /** Quiet progress, such as the file being read. */
  | { type: 'activity'; text: string }
  /** Resolves once the mascot has finished handing the artifact over. */
  | { type: 'present'; artifact: Artifact }
  /** Something that was handed over is different now. It changes where it is, and nothing is handed over again. */
  | { type: 'update'; artifact: Artifact }
  /**
   * Answers a comment. `changes` is the diff it was placed on, as it is now.
   * In a walk that can be more than one part, so there it is `parts`.
   */
  | { type: 'comment'; id: string; text: string; fixed: boolean; changes?: { branch: string; patch: string }; parts?: PartUpdate[] }
  /** Changes to go through together. Resolves once the mascot has handed over the first of it, the story. */
  | { type: 'walk'; walk: Walk }
  /** What came of finishing a review. `comments` are the ones that are with the pull request now, also if the rest did not work. */
  | { type: 'finished'; walk: string; ending: Ending; done: boolean; text: string; link?: string; comments: string[] }
  /** Asks you something. The backend waits for `answer` before it goes on. */
  | { type: 'ask'; question: Question }
  /** Names the conversation, so the next request can continue it. */
  | { type: 'session'; id: string }
  /** The turn could not be finished. */
  | { type: 'failed' }

/** A part of a walk, as it is after a fix. */
export type PartUpdate = Pick<WalkPart, 'id' | 'files' | 'patch' | 'unread'>

/** Something that can answer. The sample one lives in `composables/companion/mock.ts`, the real one in `claude.ts`. */
export interface CompanionBackend {
  respond: (request: CompanionRequest, signal: AbortSignal) => AsyncIterable<CompanionEvent>
  /** Picks up a turn that went on while the page was reloading. Fails when it is gone. */
  resume?: (turn: string, signal: AbortSignal) => AsyncIterable<CompanionEvent>
  /** Answers an `ask`. Only needed by a backend that asks. */
  answer?: (question: string, answer: Answer) => Promise<void>
}

/** What was heard. An empty text means someone started to talk or, when final, that it was only a noise. */
export interface Heard {
  text: string
  /** They stopped talking, so this is the whole message. */
  final: boolean
  /** How loud you are close to the microphone, in decibels. Whatever is a good deal softer is not you. */
  close?: number
  /** `unknown` while Mimo cannot tell your voice from others yet and waits for its name, `learnt` once it can. */
  voice?: 'unknown' | 'learnt'
}

/** Something that can listen. The sample one lives in `mock.ts`, the real one in `listen.ts`. */
export interface Ears {
  /** Yields the words so far, growing as the user speaks. The real one goes on to the next message until aborted. */
  hear: (signal: AbortSignal) => AsyncIterable<Heard>
  /** Ends the current message now, without waiting for a pause. */
  finish: () => void
  /** Forgets how loud you are. The next time it listens, it learns that again. */
  forget: () => void
}
