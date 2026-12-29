import { findSpot, parseUnifiedDiff } from '#shared/diff'
import type { Ending, Host, OutgoingComment } from '#shared/review'
import { azureAddress, azureHead, azurePull, reviewOnAzure } from './azure'
import { githubPull, reviewOnGitHub } from './github'
import type { Project } from './project'

/** What a host says about a pull request, before its commits are here. */
export interface FoundPull {
  title: string
  body: string
  author: string
  url: string
  /** True when it is your own and the host does not let you judge that. */
  own: boolean
  /** The last commit on either side, and where to get it. */
  source: { sha: string; refs: string[] }
  target: { sha: string; refs: string[] }
  /** The repository it is meant for, when that can be another one than this. */
  repository?: string
}

export interface PullRequest extends Omit<FoundPull, 'source' | 'target' | 'repository'> {
  number: number
  /** Where the branch left off, and its last commit. */
  base: string
  head: string
  host: Host
  /** False when nobody is logged in there. Then it can be read, but nothing can be sent back. */
  canSend: boolean
}

/** A comment as a host wants it, with paths from the top of the repository. */
export interface PlacedComment {
  file: string
  text: string
  /** Missing when that line is not in the pull request. */
  at?: { line: number; removed: boolean; length: number }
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
async function bring(project: Project, remote: string, { sha, refs }: FoundPull['source']) {
  const here = () => project.git('cat-file', '-e', `${sha}^{commit}`).then(() => true, () => false)
  for (const ref of refs) {
    if (await here()) return
    // A branch can be gone by now. The next one may still have it.
    await project.git('fetch', '--quiet', '--no-tags', remote, ref).catch(() => {})
  }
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

/** Where a project keeps its pull requests. The address of its remote gives that away. */
async function hostOf(project: Project) {
  const remote = await remoteOf(project)
  const azure = azureAddress((await project.git('remote', 'get-url', remote)).trim())
  return { remote, azure, host: azure ? 'azure' as const : 'github' as const }
}

export async function findPullRequest(project: Project, number: number): Promise<PullRequest> {
  const { remote: origin, azure, host } = await hostOf(project)
  let problem = ''
  const found = await (azure ? azurePull(azure, number) : githubPull(project, number))
    .catch((error) => { problem = error instanceof Error ? error.message : String(error) })
  if (found) {
    const remote = found.repository ? await remoteOf(project, found.repository) : origin
    const { source, target, title, body, author, url, own } = found
    await bring(project, remote, source)
    await bring(project, remote, target)
    return { number, title, body, author, url, own, base: await mergeBase(project, target.sha, source.sha), head: source.sha, host, canSend: true }
  }
  // Both also offer every pull request to plain git. That lacks the title.
  const plain = { number, title: '', body: '', author: '', url: '', own: false, host, canSend: false }
  try {
    await project.git('fetch', '--quiet', '--no-tags', origin, `pull/${number}/${azure ? 'merge' : 'head'}`)
  } catch {
    throw new Error(`Pull request ${number} could not be fetched. ${problem}`)
  }
  const head = (await project.git('rev-parse', azure ? 'FETCH_HEAD^2' : 'FETCH_HEAD')).trim()
  // Azure DevOps gives it merged into its target, so what it is meant for comes along.
  if (azure) return { ...plain, base: await mergeBase(project, 'FETCH_HEAD^1', head), head }
  const main = await mainBranch(project)
  if (!main) throw new Error(`There is no main branch here to compare pull request ${number} with. ${problem}`)
  const base = await mergeBase(project, main, head)
  if (base === head) throw new Error(`Pull request ${number} is already part of ${main}. Seeing what it changed takes the GitHub CLI, logged in on this machine. ${problem}`)
  return { ...plain, base, head }
}

/** The author added something since you read it, so approving would cover code nobody looked at. */
export class MovedOn extends Error {}

/** Finds the lines the comments are about in the pull request itself. */
async function place(project: Project, pull: PullRequest, comments: OutgoingComment[]) {
  const files = parseUnifiedDiff(await project.compare(pull.base, pull.head))
  // The project may be one folder of a larger repository, and the host counts from the top.
  const prefix = (await project.git('rev-parse', '--show-prefix')).trim()
  return comments.map((comment): PlacedComment => {
    const file = files.find(({ path }) => path === comment.file)
    // The line may have been rewritten here since, but the host only knows the original.
    const spot = file && findSpot(file, { ...comment, now: undefined })
    const at = spot && !spot.rewritten ? { line: spot.number, removed: !!comment.removed, length: spot.line.text.length } : undefined
    return { file: prefix + comment.file, text: comment.text, at }
  })
}

/**
 * Ends a review where the pull request lives, in the way that place has for it.
 * `placed` hears about every comment that has arrived, for when it fails halfway.
 */
export async function finishReview(project: Project, pull: PullRequest, ending: Ending, comments: OutgoingComment[], note: string, placed: () => void) {
  const { azure } = await hostOf(project)
  if ((pull.host === 'azure') !== !!azure) throw new Error('The remote of this project has changed since the review began.')
  const ready = await place(project, pull, comments)
  if (azure) {
    if (ending === 'draft') throw new Error('Azure DevOps has no draft reviews.')
    const moved = (await azureHead(azure, pull.number)) !== pull.head
    if (moved && ending === 'approve') throw new MovedOn()
    // Lines are counted in the newest version there, so in another one they would end up in the wrong place.
    await reviewOnAzure(azure, pull.number, ending, moved ? ready.map(({ file, text }) => ({ file, text })) : ready, placed)
    return pull.url
  }
  if (ending === 'approve' && (await githubPull(project, pull.number)).source.sha !== pull.head) throw new MovedOn()
  return reviewOnGitHub(project, pull.number, pull.head, ending, ready, note)
}
