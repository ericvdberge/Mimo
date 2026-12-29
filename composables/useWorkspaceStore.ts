import { defineStore } from 'pinia'
import type { Attachment, ChatMessage, ProjectInfo, Question } from '#shared/companion'
import type { Doing } from './gestures/HandControl'

export type ConnectionState = 'demo' | 'connecting' | 'connected' | 'offline'

/** When Mimo speaks out loud: only to answer something spoken, always, or never. */
export type SpeechPreference = 'reply' | 'always' | 'never'

export interface Caption {
  id: number
  text: string
  /** Greeting is the large opening line, activity is quiet progress text. */
  tone: 'greeting' | 'reply' | 'activity'
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const connection = ref<ConnectionState>('connecting')
  /** The projects the companion knows, once it is connected, and the one this page is about. */
  const projects = ref<ProjectInfo[]>([])
  const project = ref<ProjectInfo | null>(null)
  /** True when this machine can listen and talk for real. */
  const voice = ref(false)
  const speech = ref<SpeechPreference>('reply')
  /** True while Mimo is talking out loud. */
  const speaking = ref(false)
  const messages = ref<ChatMessage[]>([])
  const draft = ref('')
  const attachments = ref<Attachment[]>([])
  /** True while the microphone is open. */
  const listening = ref(false)
  /** True while Mimo does not know your voice yet, and waits for its name. */
  const strange = ref(false)
  /** True while the draft is filling up with what you are saying. */
  const hearing = ref(false)
  /** True when this machine can recognize hands. */
  const gestures = ref(false)
  /** What the camera sees, while it is on. */
  const watching = shallowRef<MediaStream | null>(null)
  /** What your hands are doing. */
  const doing = ref<Doing>(null)
  /** True while the companion is working through a request. */
  const busy = ref(false)
  /** Commands Mimo wants to run, waiting for your yes or no. */
  const questions = ref<Question[]>([])
  const caption = ref<Caption>({ id: 0, text: usePhrases().value.greeting, tone: 'greeting' })
  /** Only one popover is open at a time. */
  const popover = ref<'settings' | 'projects' | 'demo' | 'drawers' | 'gestures' | null>(null)

  const lastRequest = computed(() => messages.value.findLast(m => m.role === 'user') ?? null)

  function say(text: string, tone: Caption['tone'] = 'reply') {
    if (caption.value.text === text && caption.value.tone === tone) return
    caption.value = { id: caption.value.id + 1, text, tone }
  }

  function log(role: ChatMessage['role'], text: string, spoken = false) {
    messages.value.push({ id: messages.value.length + 1, role, text, spoken })
  }

  function togglePopover(name: NonNullable<typeof popover.value>) {
    popover.value = popover.value === name ? null : name
  }

  return {
    connection, projects, project, voice, speech, speaking, messages, draft, attachments, listening, strange, hearing, gestures, watching, doing, busy, questions, caption, popover, lastRequest, say, log, togglePopover,
  }
})
