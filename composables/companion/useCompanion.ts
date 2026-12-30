import type { Artifact, ReviewComment } from '#shared/artifact'
import type { Answer, CompanionBackend, CompanionEvent, CompanionRequest, CompanionStatus, Ears, Heard, ProjectInfo, Question } from '#shared/companion'
import { parseUnifiedDiff } from '#shared/diff'
import { guessLanguage } from '#shared/phrases'
import { type Ending, outgoing } from '#shared/review'
import { ahead } from './ahead'
import { createClaudeCompanion, type Unfinished, unfinishedTurn } from './claude'
import { isEcho, isHum, yesOrNo } from './hearing'
import { createEars, MicrophoneError } from './listen'
import { createMockCompanion, createSampleEars } from './mock'
import { Speaker } from './speaker'

/** Answers whatever is about sample content, also while a real companion is connected. */
const samples: CompanionBackend = createMockCompanion()
let backend = samples
let ears: Ears = createSampleEars()
/** One conversation per project, so you can go back and carry on where you were. */
const conversations = new Map<string, CompanionBackend>()
const speaker = import.meta.client ? new Speaker() : null
let turn: AbortController | null = null
let ear: AbortController | null = null
/** Progress that came in while Mimo was talking. It would cut the sentence short, so it waits. */
let aside: string | null = null
/** What Mimo is saying out loud, or said last. */
let said = ''
/** True when Mimo talked during the message being heard, so it may have heard itself. */
let overlap = false
/** True while what you say goes into the comment you are writing. */
let dictating = false
/** The request Mimo is still thinking about, before anything has come of it. */
let unanswered: Pick<CompanionRequest, 'text' | 'attachments'> | null = null
/** That same request, if you went on talking while Mimo was still thinking about it. */
let firstHalf: Pick<CompanionRequest, 'text' | 'attachments'> | null = null

/** Remembers across visits that the microphone was left on. */
const MICROPHONE = 'mimo-microphone'
/** Remembers the project: for this tab, and the last one for a new tab. */
const PROJECT = 'mimo-project'

/** How a request ended, and the last thing Mimo said about it. */
interface Ended { outcome: 'done' | 'failed' | 'stopped'; said: string }

/** Runs a conversation and turns what comes back into things that happen on stage. */
export function useCompanion() {
  const workspace = useWorkspaceStore()
  const mascot = useMascotStore()
  const artifacts = useArtifactsStore()
  const review = useReviewStore()
  const walks = useWalkStore()
  const walk = useWalk()
  const saved = useSavedReview()
  const language = useLanguage()
  const phrases = usePhrases()
  const note = useNote()
  const { setState, rest } = useMascot()
  const { present, release, clearStage } = usePresentation()

  /** Finds out who is there. Without a server, or a companion set up on it, the samples stay. */
  async function connect() {
    watch(free, (isFree, _, onCleanup) => {
      if (!isFree) return
      // A beat, so you can see how the last one ended.
      const beat = setTimeout(() => void takeNext(), 900)
      onCleanup(() => clearTimeout(beat))
    }, { flush: 'sync' })
    workspace.connection = 'connecting'
    const status = await $fetch<CompanionStatus>('/api/companion').catch(() => null)
    if (status?.voice) {
      workspace.voice = true
      ears = createEars()
    }
    workspace.gestures = !!status?.gestures
    if (status?.companion === 'claude') {
      workspace.projects = status.projects
      const last = sessionStorage.getItem(PROJECT) ?? localStorage.getItem(PROJECT)
      const project = status.projects.find(({ id }) => id === last) ?? status.projects[0]
      saved.keepSaving()
      workspace.connection = 'connected'
      if (project) {
        workIn(project)
        await goOnWith(project)
      }
    }
    else workspace.connection = 'demo'
    if (workspace.voice && localStorage.getItem(MICROPHONE)) await resumeListening()
  }

  /** After a reload: brings back the review you were on, and whatever Mimo was still doing for you. */
  async function goOnWith(project: ProjectInfo) {
    const review = await saved.load(project.id)
    // You may have been quicker.
    if (workspace.project?.id !== project.id) return
    if (review) {
      walks.sessions[project.id] ??= review.progress?.session
      void walk.goBackTo(review)
    }
    const left = unfinishedTurn()
    if (left?.project === project.id && !workspace.busy) void resume(left)
  }

  function workIn(project: ProjectInfo) {
    const memory = {
      get session() { return walks.sessions[project.id] },
      set session(id) { walks.sessions[project.id] = id },
    }
    backend = conversations.get(project.id) ?? createClaudeCompanion(project.id, memory)
    conversations.set(project.id, backend)
    workspace.project = project
    sessionStorage.setItem(PROJECT, project.id)
    localStorage.setItem(PROJECT, project.id)
  }

  /** Goes over to another project. What is on stage goes into the drawers of the one it belongs to. */
  function switchProject(project: ProjectInfo) {
    // Leaving halfway through a change would stop it there.
    if (workspace.busy || project.id === workspace.project?.id) return
    hush()
    said = ''
    workspace.messages = []
    void clearStage()
    const isNew = !conversations.has(project.id)
    workIn(project)
    workspace.say(phrases.value.switched(project.name))
    if (isNew) void goOnWith(project)
  }

  /** The microphone was on last time. Browsers may want a click or a key press first, and until then Mimo hears nothing. */
  async function resumeListening() {
    if (await speaker?.unlocked()) return void startListening()
    workspace.say(phrases.value.wake, 'greeting')
    const waiting = new AbortController()
    const onTouch = async (event: Event) => {
      // Enter on a button is about to click it as well.
      if (event.type === 'keydown' && (event.target as HTMLElement).closest('button')) return
      if (!workspace.listening && !(await speaker?.unlocked())) return
      if (waiting.signal.aborted) return
      waiting.abort()
      if (workspace.listening) return
      workspace.say(phrases.value.open)
      void startListening()
    }
    for (const type of ['click', 'keydown']) window.addEventListener(type, onTouch, { signal: waiting.signal })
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
      case 'update':
        // You may have thrown it away in the meantime.
        if (artifacts.byId.has(event.artifact.id)) artifacts.add(event.artifact)
        break
      case 'walk':
        aside = null
        if (workspace.caption.tone === 'activity') workspace.say('')
        await walk.begin(event.walk)
        break
      case 'comment':
        aside = null
        if (workspace.caption.tone === 'activity') workspace.say('')
        review.answer(event)
        break
      case 'finished':
        aside = null
        walk.finished(event)
        break
      case 'ask':
        aside = null
        workspace.questions.push(event.question)
        await say(phrases.value.mayI)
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
    // It does not talk over you.
    if (workspace.hearing) {
      workspace.say(text)
      return
    }
    said = workspace.speaking ? `${said} ${text}` : text
    workspace.speaking = true
    // Sentence by sentence: the first is heard sooner, and the caption keeps up with the voice.
    const spoken = guessLanguage(text, language.value)
    const sentences = [...new Intl.Segmenter(spoken, { granularity: 'sentence' }).segment(text)].map(s => s.segment.trim()).filter(Boolean)
    let end = speaker.quiet
    for (const sentence of sentences) end = speaker.say(sentence, spoken, () => workspace.say(sentence))
    void end.then(() => {
      // Something newer may have started talking in the meantime.
      if (speaker.quiet !== end) return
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
    artifacts.restSteps()
    unanswered = null
    workspace.busy = false
    workspace.questions = []
    review.letGo()
    hush()
  }

  /** Says whether Mimo may do what it asked. */
  async function answer(question: Question, reply: Answer) {
    if (workspace.speaking) hush()
    await backend.answer?.(question.id, reply)
    workspace.questions = workspace.questions.filter(({ id }) => id !== question.id)
  }

  async function send(spoken = false) {
    let text = workspace.draft.trim()
    let { attachments } = workspace
    if (!text && !attachments.length) return
    // Mimo asked something, and this is the answer. Anything else is a new message, which stops what it was doing.
    const [question] = workspace.questions
    const reply = question && !attachments.length && yesOrNo(text)
    if (reply) {
      workspace.hearing = false
      workspace.draft = ''
      return answer(question, reply)
    }
    if (workspace.connection === 'connected' && !workspace.project) {
      workspace.popover = 'projects'
      workspace.say(phrases.value.noProject)
      return
    }
    // You paused to think and went on. Both halves are one request.
    if (spoken && firstHalf) {
      text = `${firstHalf.text} ${text}`
      attachments = [...firstHalf.attachments, ...attachments]
    }
    cancel()
    unanswered = { text, attachments }
    workspace.hearing = false
    // Sound has to be unlocked while this is still a click.
    if (workspace.voice) speaker?.prime()

    workspace.log('user', text || attachments.map(a => a.name).join(', '), spoken)
    workspace.draft = ''
    workspace.attachments = []
    const request = { text, attachments, spoken, language: language.value }
    await perform(signal => backend.respond(request, signal), phrases.value.thinking)
  }

  /** Mimo has its hands free, and there is a comment in line. */
  const free = computed(() => !!review.next && !review.paused && !workspace.busy && !workspace.hearing && !workspace.speaking)

  /** Deals with the next comment in line. Unlike a message, a comment never interrupts what Mimo is doing. */
  async function takeNext() {
    const comment = review.next
    if (!comment || !free.value) return
    const { text } = comment.messages.at(-1)!
    const diff = comment.diff && artifacts.byId.get(comment.diff)
    const files = walks.partOf(comment.part)?.files ?? (diff && diff.type === 'git-diff' ? parseUnifiedDiff(diff.data.patch).map(file => file.path) : [])
    comment.status = 'working'
    workspace.log('user', text)

    const by = review.homeOf(comment)?.isDemo ? samples : backend
    const request = { text, attachments: [], spoken: false, language: language.value, comment: { ...comment, files } }
    wrapUp(comment, await perform(signal => by.respond(request, signal), phrases.value.remark))
  }

  /** Has Mimo put your verdict on the pull request, with what is still open. How that goes there is up to Claude. */
  async function finishReview(id: string, ending: Ending) {
    const mine = walks.walks[id]
    if (!mine || workspace.busy) return
    if (mine.isDemo) return workspace.say(phrases.value.sampleSend)
    hush()
    mine.finishing = ending
    mine.problem = undefined
    const rest = artifacts.byId.get(`comments-${id}`)
    const comments = rest?.type === 'review' ? outgoing(rest.data.comments) : []
    const text = phrases.value.finish[ending](mine.name)
    workspace.log('user', text)
    const request = { text, attachments: [], spoken: false, language: language.value, finish: { walk: id, ending, comments } }
    let heard = false
    const { outcome, said } = await perform(async function* (signal) {
      for await (const event of backend.respond(request, signal)) {
        if (event.type === 'finished') heard = true
        yield event
      }
    }, phrases.value.thinking)
    mine.finishing = undefined
    // It never said how it went, so do not pretend that it worked.
    if (!heard) mine.problem = [phrases.value.notSure, outcome === 'done' && said].filter(Boolean).join(' ')
  }

  /** Goes on with a turn that was not finished when the page was reloaded. */
  async function resume({ id, comment: about }: Unfinished) {
    const { resume } = backend
    if (!resume) return
    const comment = about ? review.find(about) : undefined
    if (comment) {
      comment.status = 'working'
      review.paused = false
    }
    const ended = await perform(signal => resume(id, signal), phrases.value.thinking, phrases.value.interrupted)
    if (comment) wrapUp(comment, ended)
  }

  /** A comment has had its turn. Makes sure it is not left hanging. */
  function wrapUp(comment: ReviewComment, { outcome, said }: Ended) {
    if (outcome === 'stopped') return
    // It said something, but did not put it with the comment.
    if (comment.status === 'working' && outcome === 'done' && said) review.answer({ id: comment.id, text: said, fixed: false })
    // Trying again by itself could go on forever, so that is up to you.
    if (comment.status === 'working' || outcome === 'failed') review.pause()
    else if (!review.queue.length && comment.status === 'fixed') setState('SUCCESS')
  }

  /** Goes on with the comments after a stop. */
  function goOn() {
    review.paused = false
  }

  /** Has a backend work on one request, and lets everything it reports happen on stage. */
  async function perform(work: (signal: AbortSignal) => AsyncIterable<CompanionEvent>, opening: string, problem?: string): Promise<Ended> {
    const controller = (turn = new AbortController())
    let said = ''
    let failed = false
    workspace.busy = true
    release()
    setState('THINKING')
    workspace.say(opening, 'activity')

    try {
      // Mimo can talk while handing something over. Only what would change its pose has to wait for its hands.
      let hands: Promise<void> = Promise.resolve()
      const update = (artifact: Artifact) => { if (!controller.signal.aborted) void dispatch({ type: 'update', artifact }) }
      for await (const event of ahead(work(controller.signal), update)) {
        if (controller.signal.aborted) return { outcome: 'stopped', said }
        if (event.type === 'say') said = event.text
        if (event.type === 'failed') failed = true
        const handsOver = event.type === 'present' || event.type === 'walk'
        if (event.type === 'say' || event.type === 'ask' || handsOver || (event.type === 'state' && event.state === 'WORKING')) unanswered = null
        if (handsOver) {
          await hands
          if (controller.signal.aborted) return { outcome: 'stopped', said }
          hands = dispatch(event)
        }
        else if (event.type === 'state') hands = hands.then(() => (controller.signal.aborted ? undefined : dispatch(event)))
        else await dispatch(event)
      }
      await hands
      // Whatever it was busy with is over, even if nothing was handed over.
      if (controller.signal.aborted) return { outcome: 'stopped', said }
      if (['THINKING', 'WORKING'].includes(mascot.state)) rest()
      return { outcome: failed ? 'failed' : 'done', said }
    } catch (error) {
      if (controller.signal.aborted) return { outcome: 'stopped', said }
      console.error(error)
      await dispatch({ type: 'failed' })
      if (problem) workspace.say(problem)
      return { outcome: 'failed', said }
    } finally {
      if (turn === controller) {
        turn = null
        artifacts.restSteps()
        unanswered = null
        workspace.busy = false
        workspace.questions = []
      }
    }
  }

  /** Stops the current answer and lets the mascot settle. */
  function stop() {
    cancel()
    review.pause()
    workspace.say(review.paused ? phrases.value.stoppedQueue : phrases.value.stopped)
    rest()
  }

  /** Opens the microphone and keeps it open. Whatever is said is sent as soon as it has been said. */
  async function startListening() {
    if (workspace.voice) speaker?.prime()
    const { signal } = (ear = new AbortController())
    workspace.listening = true
    try {
      for await (const heard of ears.hear(signal)) {
        if (signal.aborted) return
        if (heard.voice) {
          getToKnow(heard.voice)
          continue
        }
        if (!follow(heard)) continue
        // A beat, so you can see what was understood.
        await new Promise(resolve => setTimeout(resolve, 350))
        if (signal.aborted) return
        void send(true)
      }
      workspace.listening = false
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      stopListening(error instanceof MicrophoneError ? phrases.value.noMicrophone : phrases.value.failed)
    }
  }

  /** Mimo has to know how you sound up close, or the television could give it work to do. */
  function getToKnow(voice: NonNullable<Heard['voice']>) {
    workspace.strange = voice === 'unknown'
    if (!workspace.busy && !workspace.speaking) workspace.say(workspace.strange ? phrases.value.whoAreYou : phrases.value.knowsYou)
  }

  /** Learns how you sound all over again, such as when you have moved to another spot. */
  function learnVoice() {
    ears.forget()
    if (workspace.listening) stopListening()
    toggleListening()
  }

  /** Takes in what was heard so far. Returns true once there is a message to send. */
  function follow({ text, final }: Heard) {
    if (workspace.speaking) overlap = true
    // What you are typing comes first.
    const typing = !!workspace.draft && !workspace.hearing
    const words = !isHum(text) && !(overlap && isEcho(text, said))
    const meant = !typing && words
    if (final) overlap = false

    // With a comment open, that is what you are talking about. If it closes halfway, the rest is not a message to Mimo.
    if (words && note.value && workspace.voice && !workspace.hearing) dictating = true
    if (dictating) {
      if (words && workspace.speaking) hush()
      note.value?.hear(words ? text : '', final)
      if (final) {
        dictating = false
        stopHearing()
      }
      return false
    }

    if (meant) {
      if (workspace.speaking) hush()
      if (!workspace.hearing) firstHalf = unanswered
      if (!workspace.busy && mascot.state !== 'LISTENING') {
        release()
        setState('LISTENING')
      }
      workspace.hearing = true
      workspace.draft = text
    }
    // Someone starts to talk. Mimo looks up before it knows what they say.
    else if (!text && !final && !typing && !workspace.busy && !workspace.speaking && mascot.state === 'IDLE') setState('LISTENING')
    else if (final) {
      if (workspace.hearing) workspace.draft = ''
      stopHearing()
    }
    return meant && final
  }

  function stopHearing() {
    workspace.hearing = false
    if (!workspace.busy && mascot.state === 'LISTENING') rest()
  }

  /** Closes the microphone. What was said but not sent stays in the input. */
  function stopListening(reason?: string) {
    ear?.abort(new DOMException('Stopped', 'AbortError'))
    ear = null
    overlap = dictating = false
    workspace.listening = workspace.strange = false
    localStorage.removeItem(MICROPHONE)
    stopHearing()
    if (reason) workspace.say(reason)
    else if (!workspace.busy && !workspace.speaking) workspace.say(phrases.value.ready)
  }

  function toggleListening() {
    if (workspace.listening) return stopListening()
    if (workspace.voice) localStorage.setItem(MICROPHONE, 'on')
    workspace.draft = ''
    if (!workspace.busy && !workspace.speaking) workspace.say(workspace.voice ? phrases.value.open : phrases.value.listening)
    void startListening()
  }

  return {
    connect,
    dispatch,
    switchProject,
    /** Sends what is in the input. While you are still talking it takes that as the end of your message. */
    send: () => (workspace.hearing ? ears.finish() : send()),
    answer,
    stop,
    goOn,
    finishReview,
    toggleListening,
    learnVoice,
  }
}
