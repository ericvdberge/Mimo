import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import type { CompanionEvent } from '~/services/companion/types'
import { phrasesFor } from '~/utils/phrases'
import type { Project } from './project'
import { createStageTools, type Journal, note } from './stage-tools'

export const Turn = z.object({
  text: z.string().max(20_000),
  /** Two letters. Used for Mimo's own lines; Claude follows the language it is spoken to in. */
  language: z.string().regex(/^[a-z]{2}$/).default('en'),
  spoken: z.boolean().default(false),
  /** Which project it is about, by id. */
  project: z.string(),
  /** Continues an earlier conversation. */
  session: z.string().uuid().optional(),
  attachments: z.array(z.object({ name: z.string(), type: z.string(), data: z.string().base64() })).max(8).default([]),
})
export type Turn = z.infer<typeof Turn>

const CHARACTER = `
# Who you are here
You are Mimo, a small, friendly companion who lives in a workspace called atelier. The person sees you as a character standing in front of them. They talk or type to you, and you hand them things: a screenshot, a film, a diff, test results, the running app, or a list of what you did.

# How you talk
Everything you write appears above your head and may be read aloud, so write the way people speak. Two short sentences at the very most, about twenty words together: every word takes time to say. No markdown, lists, code, file paths or emoji. Say times and numbers the way people say them. Answer in the language they use.
Before work that takes more than a moment, say in one short sentence what you are going to do. When you are done, say what matters most about the result. The panel shows the details, so do not repeat them.
Spoken messages come from speech recognition and may contain a misheard word. Go with what makes sense in this project.

# How you work
Show, rather than tell: hand over the one thing that answers the request best. Hand over a second only when they asked for it. The hand-over tools do the real thing, so never claim a result you did not get from them.
After changing code, check it by running the tests with show set to false, unless they asked to see them.
You have no terminal. If something needs one, say so plainly.
Leave changes uncommitted, so they can look at them first.
`

const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

function toMessage({ text, spoken, attachments }: Turn): SDKUserMessage {
  type Block = Exclude<SDKUserMessage['message']['content'], string>[number]
  const files = attachments.map(({ name, type, data }): Block => {
    const picture = PICTURES.find(kind => kind === type)
    if (picture) return { type: 'image', source: { type: 'base64', media_type: picture, data } }
    if (type === 'application/pdf') return { type: 'document', title: name, source: { type: 'base64', media_type: type, data } }
    return { type: 'text', text: `Attached file “${name}”:\n\n${Buffer.from(data, 'base64').toString('utf8')}` }
  })
  const words = text.trim() || 'Have a look at what I attached.'
  return {
    type: 'user',
    parent_tool_use_id: null,
    message: { role: 'user', content: [...files, { type: 'text', text: spoken ? `(spoken) ${words}` : words }] },
  }
}

/** What each conversation has done so far, by session. */
const journals = new Map<string, Journal>()

/** Captions are plain text, whatever slips through. */
const plain = (text: string) => text.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim()

/** Runs one request to the end, reporting everything that should happen on stage along the way. */
export async function runTurn(turn: Turn, project: Project, emit: (event: CompanionEvent) => void, signal: AbortSignal) {
  const { companionModel } = useRuntimeConfig()
  const { doing, done } = phrasesFor(turn.language)
  const journal = (turn.session && journals.get(turn.session)) || []

  const abortController = new AbortController()
  const abort = () => abortController.abort()
  signal.addEventListener('abort', abort, { once: true })

  async function* prompt() {
    yield toMessage(turn)
  }

  emit({ type: 'state', state: 'THINKING' })
  try {
    const run = query({
      prompt: prompt(),
      options: {
        cwd: project.root,
        resume: turn.session,
        abortController,
        model: companionModel || undefined,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: CHARACTER },
        // Files in the project and the stage. No shell, no web, nobody else's servers.
        tools: ['Read', 'Edit', 'Write', 'Glob', 'Grep'],
        mcpServers: { stage: createStageTools({ project, projectId: turn.project, language: turn.language, journal, emit, signal }) },
        strictMcpConfig: true,
        settingSources: ['project'],
        permissionMode: 'acceptEdits',
        // Files inside the project never get here. Beyond those, only the stage gets a yes.
        canUseTool: async tool => (tool.startsWith('mcp__stage__')
          ? { behavior: 'allow' }
          : { behavior: 'deny', message: 'Only files inside the project are available here.' }),
      },
    })

    for await (const message of run) {
      if (message.type === 'system' && message.subtype === 'init') {
        journals.set(message.session_id, journal)
        emit({ type: 'session', id: message.session_id })
      }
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

  function began(tool: string, input: { file_path?: string }) {
    const name = tool.replace('mcp__stage__', '')
    const path = (input.file_path && project.local(input.file_path)) || ''
    const file = path.split('/').at(-1)!
    const known = name in doing && (path || !input.file_path)
    emit({ type: 'state', state: 'WORKING' })
    emit({ type: 'activity', text: known ? doing[name as keyof typeof doing](file) : doing.look() })
    if (path && (name === 'Edit' || name === 'Write')) note(journal, done[name](file), path)
  }
}
