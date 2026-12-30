import { randomUUID } from 'node:crypto'
import type { ActivityData, Artifact } from '#shared/artifact'
import type { CompanionEvent } from '#shared/companion'
import { phrasesFor, type Words, wordsIn } from '#shared/phrases'
import type { Finishing } from '../utils/finishing'
import type { Project } from '../utils/project'
import { findWalk, isLive, type OpenWalk, placeComments } from '../utils/walks'
import type { TestPlan } from '../utils/test-plan'
import type { Turn } from './turn'

/** Everything an agent and its tools need to know about the request they work on. They look nowhere else. */
export interface Job {
  project: Project
  projectId: string
  language: string
  phrases: ReturnType<typeof phrasesFor>
  /** What was done in this conversation so far. */
  journal: ActivityData['steps']
  /** The commands that need no asking any more, for as long as the conversation lasts. */
  commands: Set<string>
  /** The same for sites in the shared browser window, and the sites that are fine for this one request. */
  sites: Set<string>
  sitesForNow: Set<string>
  /** What is being tested in the browser. */
  tests: { plan?: TestPlan }
  /** The comment it is about, the diff from before anything was done about it, and the files changed for it. */
  comment?: NonNullable<Turn['comment']> & { before: string; touched: Set<string> }
  /** The walk that comment belongs to. */
  walk?: OpenWalk
  /** Whether the project folder holds what it is about. Other changes can be talked about, but not touched. */
  live: boolean
  /** The review that is being finished. */
  finishing?: Finishing
  signal: AbortSignal
  /** Says that this may go on for a while without anyone watching. */
  takesLong: () => void
  emit: (event: CompanionEvent) => void
  /** Puts something in their hands. */
  present: (part: Pick<Artifact, 'type' | 'title' | 'detail' | 'data'>) => void
  /** Notes what was done, for the activity panel. Repeating yourself updates the last note instead. */
  log: (what: Words | string, detail?: string) => void
  /** Keeps what the next request in this conversation needs to know. */
  remember: (session: string) => void
}

/** What is kept of each conversation, by session. */
const conversations = new Map<string, Pick<Job, 'journal' | 'commands' | 'sites' | 'tests'>>()

/**
 * Comments being dealt with: the diff from when each came in, and the files
 * changed for it since. It can take more than one turn, if it is interrupted.
 */
const pending = new Map<string, { before: string; touched: Set<string> }>()

/** Gets everything together for one request. */
export async function openJob(turn: Turn, project: Project, report: (event: CompanionEvent) => void, signal: AbortSignal, takesLong: () => void): Promise<Job> {
  const { language, project: projectId } = turn
  const kept = (turn.session && conversations.get(turn.session)) || { journal: [], commands: new Set<string>(), sites: new Set<string>(), tests: {} }
  const { journal } = kept
  if (turn.comment && !pending.has(turn.comment.id)) {
    pending.set(turn.comment.id, { before: (await project.changes()).patch, touched: new Set() })
  }
  const walk = turn.comment?.part && findWalk(turn.comment.part.walk)
  const live = !turn.comment?.part || (!!walk && await isLive(walk))
  const emit = (event: CompanionEvent) => {
    if (event.type === 'comment') pending.delete(event.id)
    report(event)
  }
  return {
    project,
    projectId,
    language,
    phrases: phrasesFor(language),
    ...kept,
    sitesForNow: new Set(),
    comment: turn.comment && { ...turn.comment, ...pending.get(turn.comment.id)! },
    walk,
    live,
    finishing: turn.finish && await toFinish(turn.finish),
    signal,
    takesLong,
    emit,
    present: part => emit({ type: 'present', artifact: { id: randomUUID(), isDemo: false, project: projectId, ...part } as Artifact }),
    log(what, detail) {
      const label = typeof what === 'string' ? what : wordsIn(language, what)
      const time = new Date().toLocaleTimeString('nl', { hour: '2-digit', minute: '2-digit' })
      const last = journal.at(-1)
      if (last?.label === label) Object.assign(last, { detail, time })
      else journal.push({ label, detail, time, status: 'done' })
    },
    remember: session => void conversations.set(session, kept),
  }
}

async function toFinish({ walk, ending, comments }: NonNullable<Turn['finish']>): Promise<Finishing> {
  const open = findWalk(walk)
  if (!open) throw new Error('That review is not open any more')
  return { walk, ending, name: open.name, pull: open.pull, head: open.head, comments: await placeComments(open, comments) }
}
