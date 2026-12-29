import { execFile } from 'node:child_process'
import { z } from 'zod'
import type { Ending } from '#shared/review'
import type { FoundPull, PlacedComment } from './pulls'

export interface AzureAddress { organization: string; project: string; repository: string }

/** Reads where a repository lives from its remote, or returns null when that is not Azure DevOps. */
export function azureAddress(remote: string): AzureAddress | null {
  const ssh = /^(?:ssh:\/\/)?[^@/]+@(?:ssh\.dev\.azure\.com|vs-ssh\.visualstudio\.com)(?::22)?[:/]v3\/([^/]+)\/([^/]+)\/([^/]+?)\/?$/i.exec(remote)
  const web = /^https?:\/\/(?:[^@/]+@)?(?:dev\.azure\.com\/([^/]+)|([^./]+)\.visualstudio\.com)\/(?:DefaultCollection\/)?(?:([^/]+)\/)?_git\/([^/]+?)\/?$/i.exec(remote)
  const parts = ssh ? ssh.slice(1) : web && [web[1] ?? web[2], web[3] ?? web[4], web[4]]
  if (!parts) return null
  // A project that has the same name as its repository can be left out of the address.
  const [organization, project, repository] = parts.map(part => decodeURIComponent(part!))
  return { organization: organization!, project: project!, repository: repository! }
}

/** Azure DevOps, as the Azure CLI knows it. The same for everyone. */
const RESOURCE = '499b84ac-1321-427f-aa17-267ca6975798'

/** A token of whoever is logged in to the Azure CLI on this machine, or the one set for Azure DevOps. */
async function authorization() {
  const own = process.env.AZURE_DEVOPS_EXT_PAT
  if (own) return `Basic ${Buffer.from(`:${own}`).toString('base64')}`
  const token = await new Promise<string>((done, fail) => {
    // On Windows it is a script, which only starts through a shell. Nothing in here comes from outside.
    execFile('az', ['account', 'get-access-token', '--resource', RESOURCE, '--query', 'accessToken', '-o', 'tsv'], { timeout: 60_000, shell: process.platform === 'win32' }, (error, out, problem) => {
      if (error) fail(new Error(error.code === 'ENOENT' ? 'The Azure CLI is not installed' : `The Azure CLI gave no access. Try az login. ${problem.trim()}`))
      else done(out.trim())
    })
  })
  return `Bearer ${token}`
}

/** Logs in once, for the few requests that belong together. */
async function connect({ organization, project, repository }: AzureAddress) {
  const headers = { 'authorization': await authorization(), 'content-type': 'application/json', 'accept': 'application/json' }
  const top = `https://dev.azure.com/${encodeURIComponent(organization)}`
  const request = async (url: string, method = 'GET', body?: unknown): Promise<unknown> => {
    const response = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(30_000) })
      .catch((error) => { throw new Error('Azure DevOps could not be reached', { cause: error }) })
    // Without a valid login it does not refuse, but answers with its login page.
    if ([203, 302, 401].includes(response.status)) throw new Error('Azure DevOps did not accept the login. Try az login, with the account of this organization.')
    const answer = await response.json().catch(() => null) as { message?: string } | null
    if (!response.ok) throw new Error(answer?.message || `Azure DevOps answered ${response.status}`)
    return answer
  }
  const pulls = `${top}/${encodeURIComponent(project)}/_apis/git/repositories/${encodeURIComponent(repository)}/pullRequests`
  return {
    pull: (path: string, method?: string, body?: unknown) => request(`${pulls}/${path}?api-version=7.1`, method, body),
    me: async () => z.object({ authenticatedUser: z.object({ id: z.string() }) }).parse(await request(`${top}/_apis/connectionData`)).authenticatedUser.id,
  }
}

const Commit = z.object({ commitId: z.string() })
const Answer = z.object({
  title: z.string(),
  description: z.string().nullish(),
  createdBy: z.object({ displayName: z.string() }).nullish(),
  sourceRefName: z.string(),
  targetRefName: z.string(),
  lastMergeSourceCommit: Commit,
  lastMergeTargetCommit: Commit,
})

export async function azurePull(address: AzureAddress, number: number): Promise<FoundPull> {
  const { pull } = await connect(address)
  const answer = Answer.parse(await pull(String(number)))
  const { organization, project, repository } = address
  return {
    title: answer.title,
    body: answer.description?.trim() ?? '',
    author: answer.createdBy?.displayName ?? '',
    url: `https://dev.azure.com/${[organization, project, '_git', repository, 'pullrequest', number].map(encodeURIComponent).join('/')}`,
    // Whether your own vote counts is up to the policies there.
    own: false,
    // The first one holds both sides, also when it comes from a fork, but is not there when they conflict.
    source: { sha: answer.lastMergeSourceCommit.commitId, refs: [`pull/${number}/merge`, answer.sourceRefName] },
    target: { sha: answer.lastMergeTargetCommit.commitId, refs: [answer.targetRefName] },
  }
}

/** The last commit in a pull request right now. */
export async function azureHead(address: AzureAddress, number: number) {
  const { pull } = await connect(address)
  return Answer.parse(await pull(String(number))).lastMergeSourceCommit.commitId
}

const VOTES = { approve: 10, wait: -5 } as const

/**
 * Leaves the comments and then votes. There is no such thing as a draft there, and
 * comments go one by one, so `placed` is called after each. The vote comes last:
 * without its comments it would say too little.
 */
export async function reviewOnAzure(address: AzureAddress, number: number, ending: Exclude<Ending, 'draft'>, comments: PlacedComment[], placed: () => void) {
  const { pull, me } = await connect(address)
  const id = await me()
  for (const { file, text, at } of comments) {
    const side = at?.removed ? 'left' : 'right'
    await pull(`${number}/threads`, 'POST', {
      status: 'active',
      comments: [{ parentCommentId: 0, commentType: 'text', content: at ? text : `**${file}**\n\n${text}` }],
      threadContext: at && {
        filePath: `/${file}`,
        [`${side}FileStart`]: { line: at.line, offset: 1 },
        [`${side}FileEnd`]: { line: at.line, offset: at.length + 1 },
      },
    })
    placed()
  }
  await pull(`${number}/reviewers/${id}`, 'PUT', { id, vote: VOTES[ending] })
}
