import { execFile } from 'node:child_process'
import { z } from 'zod'
import type { Ending } from '#shared/review'
import type { Project } from './project'
import type { FoundPull, PlacedComment } from './pulls'

/** What this needs from GitHub's answer about a pull request. */
const Answer = z.object({
  title: z.string(),
  body: z.string().nullish(),
  html_url: z.string(),
  user: z.object({ login: z.string() }).nullish(),
  base: z.object({ ref: z.string(), sha: z.string(), repo: z.object({ full_name: z.string() }) }),
  head: z.object({ sha: z.string() }),
})

/** The GitHub CLI, with whatever account this machine is logged in to. */
function gh(project: Project, args: string[], input?: string) {
  return new Promise<string>((done, fail) => {
    const env = { ...process.env, GH_PROMPT_DISABLED: '1' }
    const run = execFile('gh', args, { cwd: project.root, timeout: 60_000, maxBuffer: 32 * 1024 * 1024, env }, (error, out, problem) => {
      if (error) fail(new Error(error.code === 'ENOENT' ? 'The GitHub CLI is not installed' : reasonIn(out) || problem.trim() || error.message))
      else done(out)
    })
    run.stdin?.on('error', () => {})
    run.stdin?.end(input)
  })
}

/** GitHub says what is wrong in its answer. The error of the CLI only has the number. */
function reasonIn(out: string) {
  const Refusal = z.object({ message: z.string(), errors: z.array(z.union([z.string(), z.object({ message: z.string() })])).catch([]) })
  try {
    const { message, errors } = Refusal.parse(JSON.parse(out))
    return [message, ...errors.map(error => (typeof error === 'string' ? error : error.message))].join('. ')
  } catch {
    return ''
  }
}

/** What GitHub knows about a pull request, and whether it is your own: that one you cannot approve there. */
export async function githubPull(project: Project, number: number): Promise<FoundPull> {
  const [answer, me] = await Promise.all([
    gh(project, ['api', `repos/{owner}/{repo}/pulls/${number}`]).then(out => Answer.parse(JSON.parse(out))),
    gh(project, ['api', 'user', '--jq', '.login']).then(out => out.trim(), () => ''),
  ])
  const author = answer.user?.login ?? ''
  return {
    title: answer.title,
    body: answer.body?.trim() ?? '',
    author,
    url: answer.html_url,
    own: !!author && author === me,
    source: { sha: answer.head.sha, refs: [`pull/${number}/head`] },
    target: { sha: answer.base.sha, refs: [answer.base.ref] },
    repository: answer.base.repo.full_name,
  }
}

const EVENTS = { draft: undefined, approve: 'APPROVE', wait: 'REQUEST_CHANGES' } as const

/**
 * Puts a review on GitHub, all at once. A draft can only be seen by the person whose
 * account it is, until they submit it there. `note` is what it says when nothing else does.
 */
export async function reviewOnGitHub(project: Project, number: number, head: string, ending: Ending, comments: PlacedComment[], note: string) {
  const loose = comments.filter(({ at }) => !at).map(({ file, text }) => `**${file}**\n\n${text}`).join('\n\n')
  const placed = comments.flatMap(({ file, text, at }) => (at ? [{ path: file, line: at.line, side: at.removed ? 'LEFT' : 'RIGHT', body: text }] : []))
  // Asking for changes is refused without a text.
  const body = loose || (ending === 'wait' ? note : undefined)
  const out = await gh(project, ['api', `repos/{owner}/{repo}/pulls/${number}/reviews`, '--method', 'POST', '--input', '-'],
    JSON.stringify({ commit_id: head, event: EVENTS[ending], body, comments: placed }))
  return z.object({ html_url: z.string() }).parse(JSON.parse(out)).html_url
}
