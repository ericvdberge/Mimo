import { createClaudeCompanion } from '~/services/companion/claude'
import { createMockCompanion, listenToSample } from '~/services/companion/mock'
import type { CompanionBackend, CompanionEvent, CompanionStatus, Listen } from '~/services/companion/types'
import { listen, MicrophoneError } from '~/services/voice/listen'
import { Speaker } from '~/services/voice/speaker'
import { guessLanguage } from '~/utils/phrases'

let backend: CompanionBackend = createMockCompanion()
let ears: Listen = listenToSample
const speaker = import.meta.client ? new Speaker() : null
let turn: AbortController | null = null
let ear: AbortController | null = null
/** Progress that came in while Mimo was talking. It would cut the sentence short, so it waits. */
let aside: string | null = null

/** Runs a conversation and turns what comes back into things that happen on stage. */
export function useCompanion() {
  const workspace = useWorkspaceStore()
  const mascot = useMascotStore()
  const language = useLanguage()
  const phrases = usePhrases()
  const { setState, rest } = useMascot()
  const { present, release } = usePresentation()

  /** Finds out who is there. Without a server, or a companion set up on it, the samples stay. */
  async function connect() {
    workspace.connection = 'connecting'
    const status = await $fetch<CompanionStatus>('/api/companion').catch(() => null)
    if (status?.voice) {
      workspace.voice = true
      ears = listen
    }
    if (status?.companion === 'claude') {
      backend = createClaudeCompanion()
      workspace.project = status.project ?? null
      workspace.connection = 'connected'
    }
    else workspace.connection = 'demo'
  }

  /** Every event goes through here, whether it came from a backend or a demo button. */
  async function dispatch(event: CompanionEvent) {
    switch (event.type) {
      case 'state':
        setState(event.state)
        break
      case 'say':
        await say(event.text)
        break
      case 'activity':
        if (workspace.speaking) aside = event.text
        else workspace.say(event.text, 'activity')
        break
      case 'present':
        // Here is the result, so whatever was being worked on is done.
        aside = null
        if (workspace.caption.tone === 'activity') workspace.say('')
        await present(event.artifact)
        break
      case 'failed':
        workspace.say(phrases.value.failed)
        setState('ERROR')
        break
    }
  }

  /** Shows a line and, when asked to, speaks it. Waits its turn, but does not wait until it has been said. */
  async function say(text: string) {
    workspace.log('companion', text)
    const aloud = workspace.voice && (workspace.speech === 'always' || (workspace.speech === 'reply' && workspace.lastRequest?.spoken))
    if (!aloud || !speaker) {
      workspace.say(text)
      return
    }
    const mine = turn
    await speaker.quiet
    if (mine !== turn) return
    workspace.speaking = true
    // Sentence by sentence: the first is heard sooner, and the caption keeps up with the voice.
    const spoken = guessLanguage(text, language.value)
    const sentences = [...new Intl.Segmenter(spoken, { granularity: 'sentence' }).segment(text)].map(s => s.segment.trim()).filter(Boolean)
    let said = speaker.quiet
    for (const sentence of sentences) said = speaker.say(sentence, spoken, () => workspace.say(sentence))
    void said.then(() => {
      // Something newer may have started talking in the meantime.
      if (speaker.quiet !== said) return
      workspace.speaking = false
      if (aside && workspace.busy) workspace.say(aside, 'activity')
      aside = null
    })
  }

  function hush() {
    speaker?.hush()
    workspace.speaking = false
    aside = null
  }

  function cancel() {
    turn?.abort(new DOMException('Cancelled', 'AbortError'))
    turn = null
    workspace.busy = false
    hush()
  }

  async function send(spoken = false) {
    const text = workspace.draft.trim()
    const { attachments } = workspace
    if (!text && !attachments.length) return
    stopListening()
    cancel()
    // Sound has to be unlocked while this is still a click.
    if (workspace.voice) speaker?.prime()

    const controller = (turn = new AbortController())
    workspace.log('user', text || attachments.map(a => a.name).join(', '), spoken)
    workspace.draft = ''
    workspace.attachments = []
    workspace.busy = true
    release()
    setState('THINKING')
    workspace.say(phrases.value.thinking, 'activity')

    try {
      // Mimo can talk while handing something over. Only what would change its pose has to wait for its hands.
      let hands: Promise<void> = Promise.resolve()
      for await (const event of backend.respond({ text, attachments, spoken, language: language.value }, controller.signal)) {
        if (controller.signal.aborted) return
        if (event.type === 'present') {
          await hands
          if (controller.signal.aborted) return
          hands = dispatch(event)
        }
        else if (event.type === 'state') hands = hands.then(() => (controller.signal.aborted ? undefined : dispatch(event)))
        else await dispatch(event)
      }
      await hands
      // Whatever it was busy with is over, even if nothing was handed over.
      if (!controller.signal.aborted && ['THINKING', 'WORKING'].includes(mascot.state)) rest()
    } catch (error) {
      if (controller.signal.aborted) return
      console.error(error)
      await dispatch({ type: 'failed' })
    } finally {
      if (turn === controller) {
        turn = null
        workspace.busy = false
      }
    }
  }

  /** Stops the current answer and lets the mascot settle. */
  function stop() {
    cancel()
    workspace.say(phrases.value.stopped)
    rest()
  }

  /** Listens until the user has finished, then sends what they said. */
  async function startListening() {
    cancel()
    release()
    if (workspace.voice) speaker?.prime()
    const controller = (ear = new AbortController())
    workspace.listening = true
    workspace.draft = ''
    workspace.say(phrases.value.listening)
    setState('LISTENING')
    try {
      for await (const words of ears(controller.signal)) {
        if (controller.signal.aborted) return
        workspace.draft = words
      }
      if (controller.signal.aborted) return
      if (workspace.draft) {
        // A beat, so you can see what was understood.
        await new Promise(resolve => setTimeout(resolve, 350))
        if (!controller.signal.aborted) await send(true)
      }
      else stopListening(phrases.value.heardNothing)
    } catch (error) {
      if (controller.signal.aborted) return
      console.error(error)
      stopListening(error instanceof MicrophoneError ? phrases.value.noMicrophone : phrases.value.failed)
    }
  }

  function stopListening(reason?: string) {
    if (!workspace.listening) return
    ear?.abort(new DOMException('Stopped', 'AbortError'))
    ear = null
    workspace.listening = false
    if (reason ?? !workspace.draft) workspace.say(reason ?? phrases.value.ready)
    rest()
  }

  return {
    connect,
    dispatch,
    send,
    stop,
    toggleListening: () => {
      if (!workspace.listening) return startListening()
      // Pressing it again means "that was it".
      if (workspace.draft) return send(true)
      stopListening()
    },
  }
}
