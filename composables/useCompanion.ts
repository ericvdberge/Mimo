import { createMockCompanion } from '~/services/companion/mock'
import type { CompanionBackend, CompanionEvent } from '~/services/companion/types'

// Swap this for a real backend. Nothing else needs to change.
let backend: CompanionBackend | null = null
let turn: AbortController | null = null
let ear: AbortController | null = null

/** Runs a conversation and turns what comes back into things that happen on stage. */
export function useCompanion() {
  const workspace = useWorkspaceStore()
  const { setState, rest } = useMascot()
  const { present, release } = usePresentation()
  backend ??= createMockCompanion()

  /** Every event goes through here, whether it came from a backend or a demo button. */
  async function dispatch(event: CompanionEvent) {
    switch (event.type) {
      case 'state':
        setState(event.state)
        break
      case 'say':
        workspace.say(event.text)
        workspace.log('companion', event.text)
        break
      case 'activity':
        workspace.say(event.text, 'activity')
        break
      case 'present':
        await present(event.artifact)
        break
    }
  }

  function cancel() {
    turn?.abort(new DOMException('Cancelled', 'AbortError'))
    turn = null
    workspace.busy = false
  }

  async function send() {
    const text = workspace.draft.trim()
    const { attachments } = workspace
    if (!text && !attachments.length) return
    stopListening()
    cancel()

    const controller = (turn = new AbortController())
    workspace.log('user', text || attachments.map(a => a.name).join(', '))
    workspace.draft = ''
    workspace.attachments = []
    workspace.busy = true
    release()

    try {
      for await (const event of backend!.respond({ text, attachments }, controller.signal)) {
        if (controller.signal.aborted) return
        await dispatch(event)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      console.error(error)
      workspace.say('Something went wrong on my side. Try that again?')
      setState('ERROR')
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
    workspace.say('Okay, stopping there.')
    rest()
  }

  async function startListening() {
    cancel()
    release()
    const controller = (ear = new AbortController())
    workspace.listening = true
    workspace.draft = ''
    workspace.say('I’m listening')
    setState('LISTENING')
    try {
      for await (const transcript of backend!.listen(controller.signal)) {
        if (controller.signal.aborted) return
        workspace.draft = transcript
      }
      stopListening()
    } catch (error) {
      if (!controller.signal.aborted) throw error
    }
  }

  function stopListening() {
    if (!workspace.listening) return
    ear?.abort(new DOMException('Stopped', 'AbortError'))
    ear = null
    workspace.listening = false
    workspace.say(workspace.draft ? 'Got it. Send it when you’re ready.' : 'I’m here when you need me.')
    rest()
  }

  return {
    dispatch,
    send,
    stop,
    toggleListening: () => (workspace.listening ? stopListening() : startListening()),
  }
}
