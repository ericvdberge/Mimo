import { type HookCallback, query } from '@anthropic-ai/claude-agent-sdk'
import type { CompanionEvent } from '#shared/companion'
import { wordsIn } from '#shared/phrases'
import { PREFIX, serveTools } from '../tools/tool'
import { LONG_PATHS } from '../utils/long-paths'
import type { Project } from '../utils/project'
import { allowsEverything } from '../utils/questions'
import { forgotten } from '../utils/test-plan'
import { LIMITS, untilDone } from '../utils/terminal'
import { type Job, openJob } from './job'
import { toMessage } from './message'
import { type Agent, mimo } from './mimo'
import { permissionFor } from './permission'
import type { Turn } from './turn'

/** Runs one request to the end, reporting everything that should happen on stage along the way. */
export async function runTurn(turn: Turn, project: Project, report: (event: CompanionEvent) => void, signal: AbortSignal, takesLong: () => void) {
  const job = await openJob(turn, project, report, signal, takesLong)
  job.emit({ type: 'state', state: 'THINKING' })
  if (turn.finish) takesLong()
  await runAgent(mimo, job, turn)
}

/** Captions are plain text, whatever slips through. */
const plain = (text: string) => text.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim()

/** Has an agent work on a job. This is the only place that knows how to run Claude. */
async function runAgent({ instructions, builtIn, tools }: Agent, job: Job, turn: Turn) {
  const { project, phrases: { doing, done }, emit, signal } = job
  const { companionModel } = useRuntimeConfig()
  const abortController = new AbortController()
  const abort = () => abortController.abort()
  signal.addEventListener('abort', abort, { once: true })

  async function* prompt() {
    yield toMessage(turn, job)
  }

  try {
    const run = query({
      prompt: prompt(),
      options: {
        cwd: project.root,
        env: { ...process.env, ...LIMITS, ...LONG_PATHS },
        resume: turn.session,
        abortController,
        model: companionModel || undefined,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: instructions(allowsEverything(), !!project.copyOf) },
        tools: builtIn(job.live),
        skills: 'all',
        mcpServers: { stage: serveTools(tools, job) },
        strictMcpConfig: true,
        settingSources: ['project'],
        permissionMode: 'acceptEdits',
        // That mode also lets a command remove files, and those may not be in git yet.
        settings: { permissions: { ask: ['Bash(rm *)'] } },
        allowedTools: [...job.commands].map(rule => `Bash(${rule})`),
        canUseTool: permissionFor(job),
        hooks: {
          PostToolUse: [{ matcher: 'Bash', hooks: [ran] }],
          Stop: [{ hooks: [stops] }],
          PostToolUseFailure: [{ matcher: 'Bash', hooks: [ran] }],
        },
      },
    })

    for await (const message of untilDone(run)) {
      if (message.type === 'system' && message.subtype === 'init') {
        job.remember(message.session_id)
        emit({ type: 'session', id: message.session_id })
      }
      else if (message.type === 'system' && message.subtype === 'api_retry') emit({ type: 'activity', text: doing.retry() })
      else if (message.type === 'assistant' && !message.parent_tool_use_id) {
        for (const block of message.message.content) {
          if (block.type === 'text' && plain(block.text)) emit({ type: 'say', text: plain(block.text) })
          if (block.type === 'tool_use') began(block.name, block.input as { file_path?: string })
        }
      }
      else if (message.type === 'result' && message.subtype !== 'success') {
        throw new Error(message.errors.join('\n') || message.subtype)
      }
    }
  } finally {
    signal.removeEventListener('abort', abort)
  }

  /** Asks once. If it still leaves steps open after that, it can stop. */
  async function stops(...[input]: Parameters<HookCallback>): ReturnType<HookCallback> {
    const reason = input.hook_event_name === 'Stop' && !input.stop_hook_active && forgotten(job)
    return reason ? { decision: 'block', reason } : {}
  }

  async function ran(...[input]: Parameters<HookCallback>): ReturnType<HookCallback> {
    if (input.hook_event_name === 'PostToolUse' || input.hook_event_name === 'PostToolUseFailure') {
      const { command, description } = input.tool_input as { command: string; description?: string }
      job.log(description ?? done.Bash(), command)
    }
    return {}
  }

  function began(name: string, input: { file_path?: string }) {
    const tool = tools.find(tool => name === PREFIX + tool.name)
    if (tool?.takesLong) job.takesLong()
    const path = (input.file_path && project.local(input.file_path)) || ''
    const file = path.split('/').at(-1)!
    const known = name in doing && (path || !input.file_path)
    emit({ type: 'state', state: 'WORKING' })
    emit({ type: 'activity', text: tool ? wordsIn(job.language, tool.doing) : known ? doing[name as keyof typeof doing](file) : doing.look() })
    if (path && (name === 'Edit' || name === 'Write')) {
      job.comment?.touched.add(path)
      job.log(done[name](file), path)
    }
  }
}
