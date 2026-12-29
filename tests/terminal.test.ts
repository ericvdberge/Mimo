import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { LIMITS, untilDone } from '../server/utils/terminal.ts'

/** Stands in for Claude: first asks for one command, then says it is done. */
async function claudeThatRuns(input: object) {
  const answers: string[] = []
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const { tools = [], messages = [], model } = body ? JSON.parse(body) : {}
    const result = messages.flatMap((it: { content: unknown }) => (Array.isArray(it.content) ? it.content : [])).find((it: { type: string }) => it.type === 'tool_result')
    if (result) answers.push(JSON.stringify(result.content))
    const run = !result && tools.some((it: { name: string }) => it.name === 'Bash')
    const events = [
      { type: 'message_start', message: { id: 'msg', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: run ? { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: {} } : { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: run ? { type: 'input_json_delta', partial_json: JSON.stringify(input) } : { type: 'text_delta', text: 'Done.' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: run ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ]
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    response.end(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''))
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return { answers, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => { server.closeAllConnections(); server.close() } }
}

/** Runs a turn the way the agent does, and returns what Claude heard back from the command. */
async function turn(input: object) {
  const home = await mkdtemp(join(tmpdir(), 'mimo-'))
  const claude = await claudeThatRuns(input)
  async function* prompt(): AsyncGenerator<SDKUserMessage> {
    yield { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'Go.' } }
  }
  try {
    const run = query({
      prompt: prompt(),
      options: {
        cwd: home,
        env: { PATH: process.env.PATH, HOME: home, ANTHROPIC_BASE_URL: claude.url, ANTHROPIC_API_KEY: 'none', ...LIMITS },
        tools: ['Bash'],
        settingSources: [],
        canUseTool: async () => ({ behavior: 'allow' }),
      },
    })
    let result: string | undefined
    for await (const message of untilDone(run)) if (message.type === 'result') result = message.subtype
    assert.equal(result, 'success')
    return claude.answers[0] ?? ''
  } finally {
    claude.stop()
    await rm(home, { recursive: true, force: true })
  }
}

test('a turn ends when a command never does', { timeout: 40_000 }, async () => {
  const answer = await turn({ command: 'echo started; sleep 300', description: 'Start the app', timeout: 2000 })
  assert.match(answer, /started/)
  assert.match(answer, /timed out/i)
})

test('a turn ends when a command asks for the background', { timeout: 40_000 }, async () => {
  const answer = await turn({ command: 'sleep 300', description: 'Start the app', timeout: 2000, run_in_background: true })
  assert.doesNotMatch(answer, /running in background/i)
})

test('a run that goes on after its result is closed', { timeout: 5000 }, async () => {
  let close = () => {}
  const closed = new Promise<void>((done) => { close = done })
  async function* stuck() {
    yield { type: 'result' }
    await closed
    throw new Error('Closed')
  }
  const seen: string[] = []
  for await (const { type } of untilDone(Object.assign(stuck(), { close }), 20)) seen.push(type)
  assert.deepEqual(seen, ['result'])
})
