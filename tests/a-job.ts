import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Answer, CompanionEvent } from '../shared/companion.ts'
import { type Job, openJob } from '../server/agents/job.ts'
import { mimo } from '../server/agents/mimo.ts'
import { Turn } from '../server/agents/turn.ts'
import { serveTools } from '../server/tools/tool.ts'
import { clearMedia } from '../server/utils/media.ts'
import { Project } from '../server/utils/project.ts'
import { answerQuestion } from '../server/utils/questions.ts'
import { dropReview } from '../server/utils/reviews.ts'

/** What `.env` says. A test can change it. */
export const settings = { companionAllow: '' }
Object.assign(globalThis, { useRuntimeConfig: () => settings })

after(clearMedia)

const LINES = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`)

/** A real project in a folder of its own: a main branch, and a branch `feature` with a change in two files. */
export function aProject(config: object = {}) {
  const root = mkdtempSync(join(tmpdir(), 'mimo-test-'))
  const id = `test-${randomUUID()}`
  after(() => {
    rmSync(root, { recursive: true, force: true })
    dropReview(id)
  })
  const write = (file: string, text: string) => writeFileSync(join(root, file), text)
  const git = (...args: string[]) => void execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd: root })
  mkdirSync(join(root, 'src'))
  write('atelier.json', JSON.stringify(config))
  write('src/a.ts', `${LINES.join('\n')}\n`)
  write('src/b.ts', 'one\n')
  git('init', '-q', '-b', 'main')
  git('add', '.')
  git('commit', '-q', '-m', 'Start')
  git('checkout', '-q', '-b', 'feature')
  write('src/a.ts', `${LINES.with(5, 'LINE 6').join('\n')}\n`)
  write('src/b.ts', 'one\ntwo\n')
  git('commit', '-q', '-a', '-m', 'Change')
  return { id, root, write, git, project: new Project(root) }
}

/** Opens a job the way a request does, and writes down what the page gets to hear. Questions get the `answers`, in that order. */
export async function aJob({ id, project }: ReturnType<typeof aProject>, turn: Partial<Turn> = {}, answers: Answer[] = []) {
  const events: CompanionEvent[] = []
  const heard = <T extends CompanionEvent['type']>(type: T) => events.filter((event): event is Extract<CompanionEvent, { type: T }> => event.type === type)
  let long = false
  const job: Job = await openJob(Turn.parse({ id: randomUUID(), text: '', project: id, ...turn }), project, (event) => {
    events.push(event)
    if (event.type === 'ask') setImmediate(() => answerQuestion(event.question.id, answers.shift() ?? 'no'))
  }, new AbortController().signal, () => { long = true })

  const [here, there] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1' })
  await Promise.all([serveTools(mimo.tools, job).instance.connect(there), client.connect(here)])
  /** Uses a tool the way Claude does. */
  async function use(name: string, input: Record<string, unknown> = {}) {
    const { content, isError } = await client.callTool({ name, arguments: input }) as { content: { type: string; text?: string }[]; isError?: boolean }
    return { text: content.map(({ text }) => text ?? '').join('\n'), pictures: content.filter(({ type }) => type === 'image').length, failed: !!isError }
  }
  return { job, use, events, heard, client, tookLong: () => long }
}
