import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { aboutFinishing } from '../utils/finishing'
import type { OpenWalk } from '../utils/walks'
import type { Job } from './job'
import type { Turn } from './turn'

const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

function aboutComment({ file, line, removed, code, now, messages, part }: NonNullable<Turn['comment']>, walk: OpenWalk | undefined, live: boolean) {
  const [last, ...earlier] = messages.toReversed()
  return [
    `(comment) On ${part ? `part ${part.id} of ${walk?.name ?? 'the changes'} you are reviewing together` : 'your changes'}, at ${file}, ${removed ? `a line you took out, which was line ${line}` : `line ${line}`}:`,
    code && `> ${code}`,
    now !== undefined && 'That line has been rewritten since they saw it.',
    earlier.length && `Said about it before:\n${earlier.reverse().map(({ by, text }) => `${by === 'you' ? 'They' : 'You'}: ${text}`).join('\n')}`,
    part && !live && 'These changes are not in the project folder, so you cannot change them here. Answer, or say what should be different. The comment stays open, and can go to the author when they finish the review.',
    `They write: ${last!.text}`,
  ].filter(Boolean).join('\n\n')
}

/** What Claude gets to read of a request. */
export function toMessage({ text, spoken, attachments, comment }: Turn, { walk, live, finishing }: Pick<Job, 'walk' | 'live' | 'finishing'>): SDKUserMessage {
  type Block = Exclude<SDKUserMessage['message']['content'], string>[number]
  const files = attachments.map(({ name, type, data }): Block => {
    const picture = PICTURES.find(kind => kind === type)
    if (picture) return { type: 'image', source: { type: 'base64', media_type: picture, data } }
    if (type === 'application/pdf') return { type: 'document', title: name, source: { type: 'base64', media_type: type, data } }
    return { type: 'text', text: `Attached file “${name}”:\n\n${Buffer.from(data, 'base64').toString('utf8')}` }
  })
  const words = finishing ? aboutFinishing(finishing) : comment ? aboutComment(comment, walk, live) : text.trim() || 'Have a look at what I attached.'
  return {
    type: 'user',
    parent_tool_use_id: null,
    message: { role: 'user', content: [...files, { type: 'text', text: spoken ? `(spoken) ${words}` : words }] },
  }
}
