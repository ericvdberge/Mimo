import { defineStore } from 'pinia'
import type { Attachment, ChatMessage } from '~/services/companion/types'

export type ConnectionState = 'demo' | 'connecting' | 'connected' | 'offline'

export interface Caption {
  id: number
  text: string
  /** Greeting is the large opening line, activity is quiet progress text. */
  tone: 'greeting' | 'reply' | 'activity'
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const connection = ref<ConnectionState>('demo')
  const messages = ref<ChatMessage[]>([])
  const draft = ref('')
  const attachments = ref<Attachment[]>([])
  const listening = ref(false)
  /** True while the companion is working through a request. */
  const busy = ref(false)
  const caption = ref<Caption>({ id: 0, text: 'Hi, I’m Mimo. What are we making?', tone: 'greeting' })
  /** Only one popover is open at a time. */
  const popover = ref<'settings' | 'demo' | 'pocket' | null>(null)

  const lastRequest = computed(() => messages.value.findLast(m => m.role === 'user') ?? null)

  function say(text: string, tone: Caption['tone'] = 'reply') {
    if (caption.value.text === text && caption.value.tone === tone) return
    caption.value = { id: caption.value.id + 1, text, tone }
  }

  function log(role: ChatMessage['role'], text: string) {
    messages.value.push({ id: messages.value.length + 1, role, text })
  }

  function togglePopover(name: NonNullable<typeof popover.value>) {
    popover.value = popover.value === name ? null : name
  }

  return { connection, messages, draft, attachments, listening, busy, caption, popover, lastRequest, say, log, togglePopover }
})
