import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, test } from 'node:test'
import { azureAddress, azurePull, reviewOnAzure } from '../server/utils/azure.ts'
import { githubPull, reviewOnGitHub } from '../server/utils/github.ts'
import type { Project } from '../server/utils/project.ts'

const address = { organization: 'acme', project: 'Web shop', repository: 'front' }

test('the remote says whether it is Azure DevOps', () => {
  for (const remote of [
    'https://dev.azure.com/acme/Web%20shop/_git/front',
    'https://acme@dev.azure.com/acme/Web%20shop/_git/front',
    'https://acme.visualstudio.com/Web%20shop/_git/front',
    'https://acme.visualstudio.com/DefaultCollection/Web%20shop/_git/front',
    'git@ssh.dev.azure.com:v3/acme/Web%20shop/front',
    'acme@vs-ssh.visualstudio.com:v3/acme/Web%20shop/front',
  ]) assert.deepEqual(azureAddress(remote), address, remote)
  assert.deepEqual(azureAddress('https://dev.azure.com/acme/_git/front'), { organization: 'acme', project: 'front', repository: 'front' })
  for (const remote of ['https://github.com/acme/front.git', 'git@github.com:acme/front.git', 'https://example.com/dev.azure.com/a/b/_git/c']) assert.equal(azureAddress(remote), null, remote)
})

// Azure DevOps ----------------------------------------------------------------

const realFetch = globalThis.fetch
const realPath = process.env.PATH
afterEach(() => {
  globalThis.fetch = realFetch
  process.env.PATH = realPath
  delete process.env.AZURE_DEVOPS_EXT_PAT
})

/** Answers like Azure DevOps does, and remembers what was sent. */
function pretend(answer: (path: string) => Response) {
  process.env.AZURE_DEVOPS_EXT_PAT = 'secret'
  const sent: { path: string; body: unknown }[] = []
  globalThis.fetch = async (url, options) => {
    const { pathname } = new URL(String(url))
    if (options?.method && options.method !== 'GET') sent.push({ path: pathname, body: JSON.parse(String(options.body)) })
    return answer(pathname)
  }
  return sent
}
const PULL = '/acme/Web%20shop/_apis/git/repositories/front/pullRequests/7'
const comments = [
  { file: 'src/a.ts', text: 'Why?', at: { line: 4, removed: false, length: 10 } },
  { file: 'src/a.ts', text: 'Keep this', at: { line: 9, removed: true, length: 3 } },
  { file: 'src/b.ts', text: 'And this' },
]

test('on Azure DevOps the comments go first, and then the vote', async () => {
  const sent = pretend(path => Response.json(path.endsWith('connectionData') ? { authenticatedUser: { id: 'me' } } : {}))
  let placed = 0
  await reviewOnAzure(address, 7, 'wait', comments, () => { placed++ })
  assert.equal(placed, 3)
  assert.deepEqual(sent.map(({ path }) => path), [`${PULL}/threads`, `${PULL}/threads`, `${PULL}/threads`, `${PULL}/reviewers/me`])
  const contexts = sent.map(({ body }) => (body as { threadContext?: unknown }).threadContext)
  assert.deepEqual(contexts[0], { filePath: '/src/a.ts', rightFileStart: { line: 4, offset: 1 }, rightFileEnd: { line: 4, offset: 11 } })
  assert.deepEqual(contexts[1], { filePath: '/src/a.ts', leftFileStart: { line: 9, offset: 1 }, leftFileEnd: { line: 9, offset: 4 } })
  assert.equal(contexts[2], undefined)
  assert.deepEqual(sent.at(-1)!.body, { id: 'me', vote: -5 })

  sent.length = 0
  await reviewOnAzure(address, 7, 'approve', [], () => {})
  assert.deepEqual(sent.map(({ body }) => body), [{ id: 'me', vote: 10 }])
})

test('when a comment is refused there is no vote, and it is clear how many arrived', async () => {
  let threads = 0
  const sent = pretend((path) => {
    if (path.endsWith('connectionData')) return Response.json({ authenticatedUser: { id: 'me' } })
    return path.endsWith('threads') && ++threads === 2 ? Response.json({ message: 'TF1: no' }, { status: 400 }) : Response.json({})
  })
  let placed = 0
  await assert.rejects(reviewOnAzure(address, 7, 'approve', comments, () => { placed++ }), /TF1: no/)
  assert.equal(placed, 1)
  assert.ok(!sent.some(({ path }) => path.includes('reviewers')))
})

test('the login page of Azure DevOps is not an answer', async () => {
  pretend(() => new Response('<html>', { status: 203 }))
  await assert.rejects(azurePull(address, 7), /az login/)
})

// GitHub ----------------------------------------------------------------------

test('on GitHub approving and waiting are reviews of the version you read', { skip: process.platform === 'win32' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'gh-'))
  try {
    const pull = { title: 'T', html_url: 'u', user: { login: 'me' }, base: { ref: 'main', sha: 'b', repo: { full_name: 'a/b' } }, head: { sha: 'h' } }
    writeFileSync(join(folder, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2)
if (args[1] === 'user') console.log('me')
else if (!args.includes('POST')) console.log(${JSON.stringify(JSON.stringify(pull))})
else {
  require('fs').writeFileSync(${JSON.stringify(join(folder, 'sent'))}, require('fs').readFileSync(0))
  console.log('{"html_url":"https://github.com/r"}')
}`)
    chmodSync(join(folder, 'gh'), 0o755)
    process.env.PATH = folder + delimiter + realPath
    const project = { root: folder } as Project
    const sent = () => JSON.parse(readFileSync(join(folder, 'sent'), 'utf8'))

    assert.equal((await githubPull(project, 7)).own, true)
    assert.equal(await reviewOnGitHub(project, 7, 'h', 'wait', comments.slice(0, 2), 'Waiting'), 'https://github.com/r')
    assert.deepEqual(sent(), { commit_id: 'h', event: 'REQUEST_CHANGES', body: 'Waiting', comments: [{ path: 'src/a.ts', line: 4, side: 'RIGHT', body: 'Why?' }, { path: 'src/a.ts', line: 9, side: 'LEFT', body: 'Keep this' }] })
    await reviewOnGitHub(project, 7, 'h', 'approve', comments.slice(2), 'Waiting')
    assert.deepEqual(sent(), { commit_id: 'h', event: 'APPROVE', body: '**src/b.ts**\n\nAnd this', comments: [] })
    await reviewOnGitHub(project, 7, 'h', 'draft', comments.slice(0, 1), 'Waiting')
    assert.equal(sent().event, undefined)
  } finally {
    rmSync(folder, { recursive: true })
  }
})
