import type { Artifact } from '~/types/artifact'
import type { MascotState } from '~/types/mascot'

export interface Attachment {
  id: string
  name: string
  size: number
}

export interface ChatMessage {
  id: number
  role: 'user' | 'companion'
  text: string
}

export interface CompanionRequest {
  text: string
  attachments: Attachment[]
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

/** Implement this against a real model or agent and swap it in `useCompanion`. */
export interface CompanionBackend {
  respond: (request: CompanionRequest, signal: AbortSignal) => AsyncIterable<CompanionEvent>
  /** Yields the transcript so far, growing as the user speaks. */
  listen: (signal: AbortSignal) => AsyncIterable<string>
}
