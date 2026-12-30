import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { PREFIX } from '../tools/tool'
import { allowsEverything, ask } from '../utils/questions'
import type { Job } from './job'

/**
 * Unless everything is allowed, this is where they get to decide.
 * Files inside the project never get here, nor commands that only look around in it.
 */
export const permissionFor = ({ commands, emit }: Job): CanUseTool => async (tool, input, { suggestions = [], suppressAlwaysAllowRule, signal }) => {
  if (tool.startsWith(PREFIX)) return { behavior: 'allow' }
  if (allowsEverything()) return { behavior: 'allow' }
  if (tool !== 'Bash') return { behavior: 'deny', message: 'Only files inside the project are available here.' }
  const { command, description } = input as { command: string; description?: string }
  // What “don't ask again” would allow. It is only on offer when all of it is about commands, so the button can say what it does,
  // and when it lasts: every message is a session of its own to the SDK.
  const similar = suggestions.flatMap(it => (it.type === 'addRules' && it.behavior === 'allow' && it.destination !== 'session' ? it.rules : [undefined]))
    .map(rule => (rule?.toolName === 'Bash' ? rule.ruleContent ?? '' : ''))
  const always = !suppressAlwaysAllowRule && similar.length && similar.every(Boolean) ? similar.map(rule => rule.replace(/[: ]\*$/, '')).join(', ') : undefined

  const answer = await ask({ kind: 'command', what: command, why: description, always }, emit, signal)
  if (answer === 'no') return { behavior: 'deny', message: 'They would rather not have this command run. Do not try the same thing another way. Go on without it, or ask what they would like instead.' }
  if (answer === 'yes' || !always) return { behavior: 'allow' }
  for (const rule of similar) commands.add(rule)
  return { behavior: 'allow', updatedPermissions: [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: similar.map(ruleContent => ({ toolName: 'Bash', ruleContent })) }] }
}
