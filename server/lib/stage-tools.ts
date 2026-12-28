import { randomUUID } from 'node:crypto'
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import type { CompanionEvent } from '~/services/companion/types'
import type { ActivityData, Artifact } from '~/types/artifact'
import { phrasesFor } from '~/utils/phrases'
import { recordVideo, Step, takeScreenshot } from './browser'
import type { Project } from './project'

export type Journal = ActivityData['steps']

interface Stage {
  project: Project
  projectId: string
  language: string
  journal: Journal
  /** The comment this turn is about, the diff from before anything was done about it, and the files changed for it. */
  comment?: { id: string; file: string; files: string[]; before: string; touched: Set<string> }
  emit: (event: CompanionEvent) => void
  signal: AbortSignal
}

const Title = z.string().max(40).describe('Shown on the panel. Two to four words, in the person’s language.')
const Show = z.boolean().default(true).describe('False to look for yourself without handing anything over.')
const Path = z.string().default('/').describe('Path within the app.')

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })

/** Notes what was done, for the activity panel. Repeating yourself updates the last note instead. */
export function note(journal: Journal, label: string, detail?: string) {
  const time = new Date().toLocaleTimeString('nl', { hour: '2-digit', minute: '2-digit' })
  const last = journal.at(-1)
  if (last?.label === label) Object.assign(last, { detail, time })
  else journal.push({ label, detail, time, status: 'done' })
}

/**
 * What Mimo can put in someone's hands. Every tool does the real thing in the
 * project first, then hands over the result, so a panel never shows anything made up.
 */
export function createStageTools({ project, projectId, language, journal, comment, emit, signal }: Stage) {
  const { done, tally } = phrasesFor(language)
  type Part = Pick<Artifact, 'type' | 'title' | 'detail' | 'data'>
  const present = (part: Part) => emit({ type: 'present', artifact: { id: randomUUID(), isDemo: false, project: projectId, ...part } as Artifact })

  /** A failure is something Claude should hear about and work around, not the end of the turn. */
  const attempt = <A, R extends { content: unknown[] }>(work: (args: A) => Promise<R>) => async (args: A) => {
    try {
      return await work(args)
    } catch (error) {
      return { ...text(error instanceof Error ? error.message : String(error)), isError: true }
    }
  }

  return createSdkMcpServer({
    name: 'stage',
    alwaysLoad: true,
    tools: [
      tool('show_changes', 'Hands over a diff of everything in the project that is not committed yet.', {
        title: Title,
        message: z.string().max(80).describe('What the change does, in one short line.'),
        files: z.array(z.string()).optional().describe('Limit the diff to these files.'),
      }, attempt(async ({ title, message, files }) => {
        const { branch, patch } = await project.changes(files)
        if (!patch) return text('There are no uncommitted changes, so nothing was shown.')
        present({ type: 'git-diff', title, detail: branch, data: { branch, message, patch } })
        note(journal, done.show_changes())
        return text('The diff is in their hands.')
      })),

      tool('run_tests', 'Runs the project’s tests and hands over the results.', { title: Title, show: Show }, attempt(async ({ title, show }) => {
        const data = await project.test(signal)
        const cases = data.suites.flatMap(suite => suite.cases)
        const failed = cases.filter(test => test.status === 'failed')
        const passed = cases.filter(test => test.status === 'passed').length
        if (show) {
          present({ type: 'test-results', title, detail: data.command, data })
          emit({ type: 'state', state: failed.length ? 'ERROR' : 'SUCCESS' })
        }
        note(journal, done.run_tests(), tally(passed, failed.length))
        const problems = failed.map(test => `- ${test.name}: ${test.error ?? 'no message'}`).join('\n')
        return text(`${passed} passed, ${failed.length} failed.${problems && `\n${problems}`}`)
      })),

      tool('take_screenshot', 'Takes a picture of the running app, hands it over, and lets you see it too.', {
        title: Title,
        alt: z.string().describe('What the picture shows, for someone who cannot see it.'),
        path: Path,
        steps: z.array(Step).default([]).describe('Things to do in the app before taking the picture.'),
        phone: z.boolean().default(false).describe('Use a phone-sized screen.'),
        show: Show,
      }, attempt(async ({ title, alt, path, steps, phone, show }) => {
        const url = new URL(path, await project.url()).href
        const { glance, ...picture } = await takeScreenshot(url, steps, phone)
        if (show) {
          present({ type: 'screenshot', title, detail: project.name, data: { alt, ...picture } })
          note(journal, done.take_screenshot())
        }
        return { content: [{ type: 'image' as const, data: glance, mimeType: 'image/jpeg' }] }
      })),

      tool('record_video', 'Films the app while you use it, and hands over the film. Take a screenshot first if you do not know what is on the page. Keep it under twenty seconds, and give each part a chapter.', {
        title: Title,
        path: Path,
        steps: z.array(Step).min(1).max(16),
      }, attempt(async ({ title, path, steps }) => {
        const url = new URL(path, await project.url()).href
        const { data, seconds } = await recordVideo(url, steps)
        present({ type: 'video', title, detail: project.name, data })
        note(journal, done.record_video(), `${Math.round(seconds)} s`)
        return text(`The film is in their hands. It runs ${Math.round(seconds)} seconds.`)
      })),

      tool('open_preview', 'Hands over the running app itself, so they can try it.', { title: Title, path: Path }, attempt(async ({ title, path }) => {
        const url = new URL(path, await project.url())
        present({ type: 'live-preview', title, detail: project.name, data: { src: url.href, label: url.host + (path === '/' ? '' : path) } })
        note(journal, done.open_preview())
        return text('The app is in their hands.')
      })),

      tool('answer_comment', 'Answers the comment you were given. The answer appears next to the comment, and the changes they are looking at are brought up to date.', {
        reply: z.string().max(280).describe('What you did about it, or your answer. One or two plain sentences, in the language of the comment.'),
        fixed: z.boolean().describe('True if you changed the project because of it. False for an answer, a question back, or something you could not or would not do. It then stays open.'),
      }, attempt(async ({ reply, fixed }) => {
        if (!comment) return text('You were not given a comment, so there is nothing to answer. Just say it.')
        const { patch } = await project.changes()
        if (fixed && patch === comment.before) {
          return { ...text('Nothing in the project has changed since you got this comment, so it is not fixed. Make the change first, or answer with fixed set to false.'), isError: true }
        }
        // Their diff may have been about a few files only. It stays that way, with whatever this took.
        const changes = comment.files.length ? await project.changes([...comment.files, ...comment.touched]) : undefined
        emit({ type: 'comment', id: comment.id, text: reply, fixed, changes })
        note(journal, fixed ? done.fix_comment() : done.answer_comment(), comment.file)
        return text('Your answer is next to the comment.')
      })),

      tool('show_activity', 'Hands over a list of what you have done in this conversation. The app keeps that list itself.', { title: Title }, attempt(async ({ title }) => {
        if (!journal.length) return text('Nothing has been done yet, so nothing was shown.')
        present({ type: 'activity', title, detail: project.name, data: { steps: structuredClone(journal) } })
        return text(`The list is in their hands:\n${journal.map(step => `${step.time} ${step.label}${step.detail ? ` (${step.detail})` : ''}`).join('\n')}`)
      })),
    ],
  })
}
