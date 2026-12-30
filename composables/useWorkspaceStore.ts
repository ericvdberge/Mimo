import { defineStore } from 'pinia'
import type { Attachment, ChatMessage, CompanionEvent, ProjectInfo, Question } from '#shared/companion'
import type { Color } from '#shared/desk'
import type { MascotState } from '#shared/mascot'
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

/** One Mimo with its job. All of them can be at work, but only one stands in front of you. */
export interface Desk {
  id: string
  color: Color
  title: string
  /** What it works in. For a copy that has the id of the desk, so what belongs to a job stays with it. */
  project: ProjectInfo | null
  /** The project it is a copy of, by id. Green works in your own folder, and the samples have none. */
  copyOf?: string
  messages: ChatMessage[]
  draft: string
  attachments: Attachment[]
  /** True while it is working through a request. */
  busy: boolean
  /** What it wants to do, waiting for your yes or no. */
  questions: Question[]
  caption: Caption
  /** What it is doing while you are not looking. */
  pose: MascotState
  /** How its work ended while you were not looking. */
  news: 'done' | 'failed' | null
  /** What it made meanwhile, to hand over once you are there. */
  toShow: Extract<CompanionEvent, { type: 'present' | 'walk' }>[]
  /** The panel that was in front of you when you left. */
  left?: string
}

/** Green, the one that works in your own folder. It is always there. */
export const MINE = 'mine'

export const createDesk = (desk: Pick<Desk, 'id' | 'color' | 'title'> & Partial<Desk>, words: string): Desk => ({
  project: null, messages: [], draft: '', attachments: [], busy: false, questions: [], pose: 'IDLE', news: null, toShow: [], caption: { id: 0, text: words, tone: 'greeting' }, ...desk,
})

export const useWorkspaceStore = defineStore('workspace', () => {
  const connection = ref<ConnectionState>('connecting')
  const desks = ref<Desk[]>([createDesk({ id: MINE, color: 'green', title: '' }, usePhrases().value.greeting)])
  const deskId = ref(MINE)
  /** The Mimo in front of you. */
  const desk = computed(() => desks.value.find(({ id }) => id === deskId.value) ?? desks.value[0]!)
  /** True while you look at all of them at once. */
  const overview = ref(false)
  /** True while a new Mimo is getting its copy ready, and why that did not work. */
  const opening = ref(false)
  const openingProblem = ref('')
  /** What you are writing for a Mimo that has no job yet. */
  const fresh = ref<Pick<Desk, 'draft' | 'attachments'>>({ draft: '', attachments: [] })
  const pen = computed(() => (overview.value ? fresh.value : desk.value))
  /** Everything about one Mimo is read and written here for the one in front of you. */
  const ofDesk = <K extends keyof Desk>(key: K) => computed({ get: () => desk.value[key], set: (value) => { desk.value[key] = value } })
  const isHere = (it: Desk) => !overview.value && it.id === deskId.value
  const deskIn = (project?: string) => desks.value.find(it => it.project?.id === project) ?? desk.value

  /** The projects the companion knows, once it is connected, and the one this page is about. */
  const projects = ref<ProjectInfo[]>([])
  const project = computed(() => desk.value.project)
  /** True when this machine can listen and talk for real. */
  const voice = ref(false)
  const speech = ref<SpeechPreference>('reply')
  /** True while Mimo is talking out loud. */
  const speaking = ref(false)
  const messages = ofDesk('messages')
  const draft = computed({ get: () => pen.value.draft, set: (text) => { pen.value.draft = text } })
  const attachments = computed({ get: () => pen.value.attachments, set: (files) => { pen.value.attachments = files } })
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
  const busy = ofDesk('busy')
  const questions = ofDesk('questions')
  const caption = ofDesk('caption')
  /** Only one popover is open at a time. */
  const popover = ref<'settings' | 'projects' | 'desk' | 'take' | 'demo' | 'drawers' | 'gestures' | null>(null)

  const lastRequest = computed(() => messages.value.findLast(m => m.role === 'user') ?? null)

  function say(text: string, tone: Caption['tone'] = 'reply', by = desk.value) {
    if (by.caption.text === text && by.caption.tone === tone) return
    by.caption = { id: by.caption.id + 1, text, tone }
  }

  function log(role: ChatMessage['role'], text: string, spoken = false, by = desk.value) {
    by.messages.push({ id: by.messages.length + 1, role, text, spoken })
  }

  function togglePopover(name: NonNullable<typeof popover.value>) {
    popover.value = popover.value === name ? null : name
  }

  return {
    desks, deskId, desk, overview, opening, openingProblem, isHere, deskIn, connection, projects, project, voice, speech, speaking, messages, draft, attachments, listening, strange, hearing, gestures, watching, doing, busy, questions, caption, popover, lastRequest, say, log, togglePopover,
  }
})
