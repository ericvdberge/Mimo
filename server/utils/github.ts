import { execFile } from 'node:child_process'
import { z } from 'zod'
import type { Project } from './project'

/** What this needs from GitHub's answer about a pull request. */
const Answer = z.object({
  title: z.string(),
  body: z.string().nullish(),
  html_url: z.string(),
  user: z.object({ login: z.string() }).nullish(),
  base: z.object({ ref: z.string(), sha: z.string(), repo: z.object({ full_name: z.string() }) }),
  head: z.object({ sha: z.string() }),
})

export interface PullRequest {
  number: number
  title: string
  body: string
  author: string
  url: string
  /** Where the branch left off, and its last commit. */
  base: string
  head: string
}

/** The GitHub CLI, with whatever account this machine is logged in to. */
function gh(project: Project, args: string[]) {
  return new Promise<string>((done, fail) => {
    const env = { ...process.env, GH_PROMPT_DISABLED: '1' }
    execFile('gh', args, { cwd: project.root, timeout: 60_000, maxBuffer: 32 * 1024 * 1024, env }, (error, out, problem) => {
      if (error) fail(new Error(error.code === 'ENOENT' ? 'The GitHub CLI is not installed' : reasonIn(out) || problem.trim() || error.message))
      else done(out)
    })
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

/** The remote a repository lives at. Someone who works from a fork has two. */
async function remoteOf(project: Project, repository?: string) {
  const remotes = (await project.git('remote', '-v')).split('\n').map(line => line.split(/\s+/)).filter(([name]) => name)
  const match = repository && remotes.find(([, url]) => url?.replace(/\.git$/, '').toLowerCase().endsWith(repository.toLowerCase()))
  const name = match ? match[0] : remotes.find(([name]) => name === 'origin')?.[0] ?? remotes[0]?.[0]
  if (!name) throw new Error('This project has no remote, so there are no pull requests to get.')
  return name
}

/** Gets a commit from the remote, unless it is here already. The folder itself stays as it is. */
async function bring(project: Project, remote: string, sha: string, ref: string) {
  const here = () => project.git('cat-file', '-e', `${sha}^{commit}`).then(() => true, () => false)
  if (!(await here())) await project.git('fetch', '--quiet', '--no-tags', remote, ref)
  if (!(await here())) await project.git('fetch', '--quiet', '--no-tags', remote, sha)
}

/** The branch everything comes together in, or null when there is only one. */
export async function mainBranch(project: Project) {
  const named = await project.git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').then(out => out.trim(), () => '')
  for (const name of [named, 'origin/main', 'origin/master', 'main', 'master'].filter(Boolean)) {
    if (await project.git('rev-parse', '--verify', '--quiet', `${name}^{commit}`).then(() => true, () => false)) return name
  }
  return null
}

const mergeBase = async (project: Project, a: string, b: string) => (await project.git('merge-base', a, b)).trim()

export async function findPullRequest(project: Project, number: number): Promise<PullRequest> {
  let problem = ''
  const answer = await gh(project, ['api', `repos/{owner}/{repo}/pulls/${number}`])
    .then(out => Answer.parse(JSON.parse(out)))
    .catch((error) => { problem = error instanceof Error ? error.message : String(error) })
  if (answer) {
    const remote = await remoteOf(project, answer.base.repo.full_name)
    await bring(project, remote, answer.head.sha, `pull/${number}/head`)
    await bring(project, remote, answer.base.sha, answer.base.ref)
    return {
      number,
      title: answer.title,
      body: answer.body?.trim() ?? '',
      author: answer.user?.login ?? '',
      url: answer.html_url,
      base: await mergeBase(project, answer.base.sha, answer.head.sha),
      head: answer.head.sha,
    }
  }
  // GitHub also offers every pull request to plain git. That lacks the title, and the branch it is meant for.
  try {
    await project.git('fetch', '--quiet', '--no-tags', await remoteOf(project), `pull/${number}/head`)
  } catch {
    throw new Error(`Pull request ${number} could not be fetched. ${problem}`)
  }
  const head = (await project.git('rev-parse', 'FETCH_HEAD')).trim()
  const main = await mainBranch(project)
  if (!main) throw new Error(`There is no main branch here to compare pull request ${number} with. ${problem}`)
  const base = await mergeBase(project, main, head)
  if (base === head) throw new Error(`Pull request ${number} is already part of ${main}. Seeing what it changed takes the GitHub CLI, logged in on this machine. ${problem}`)
  return { number, title: '', body: '', author: '', url: '', base, head }
}
