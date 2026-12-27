import type { Artifact } from '~/types/artifact'
import type { MascotState } from '~/types/mascot'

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
}

/** What `GET /api/companion` reports. */
export interface CompanionStatus {
  companion: 'claude' | 'demo'
  /** The project it works in. */
  project?: string
  /** Whether speech is installed on this machine. */
  voice: boolean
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
  /** Names the conversation, so the next request can continue it. */
  | { type: 'session'; id: string }
  /** The turn could not be finished. */
  | { type: 'failed' }

/** Something that can answer. The sample one lives in `mock.ts`, the real one in `claude.ts`. */
export interface CompanionBackend {
  respond: (request: CompanionRequest, signal: AbortSignal) => AsyncIterable<CompanionEvent>
}

/** What was heard. An empty text means someone started to talk or, when final, that it was only a noise. */
export interface Heard {
  text: string
  /** They stopped talking, so this is the whole message. */
  final: boolean
}

/** Something that can listen. The sample one lives in `mock.ts`, the real one in `services/voice/listen.ts`. */
export interface Ears {
  /** Yields the words so far, growing as the user speaks. The real one goes on to the next message until aborted. */
  hear: (signal: AbortSignal) => AsyncIterable<Heard>
  /** Ends the current message now, without waiting for a pause. */
  finish: () => void
}
