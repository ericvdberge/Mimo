import type { Artifact, ReviewComment } from '#shared/artifact'
import type { Answer, CompanionBackend, CompanionEvent, CompanionRequest, CompanionStatus, Ears, Heard, ProjectInfo, Question } from '#shared/companion'
import { COLORS, type DeskInfo, titleOf } from '#shared/desk'
import { parseUnifiedDiff } from '#shared/diff'
import { guessLanguage } from '#shared/phrases'
import { type Ending, outgoing } from '#shared/review'
import { ahead } from './ahead'
import { createClaudeCompanion, type Unfinished, unfinishedTurn } from './claude'
import { isEcho, isHum, yesOrNo } from './hearing'
import { createEars, MicrophoneError } from './listen'
import { createMockCompanion, createSampleEars } from './mock'
import { Speaker } from './speaker'
import { createDesk, type Desk, MINE } from '~/composables/useWorkspaceStore'

/** Answers whatever is about sample content, also while a real companion is connected. */
const samples: CompanionBackend = createMockCompanion()
let ears: Ears = createSampleEars()
/** Counts how often you went to another Mimo, so that only the last one goes on. */
let visits = 0
/** The Mimo that is on its way to you and has shown nothing yet. */
let arriving: Desk | null = null
/** One conversation per project, so you can go back and carry on where you were. */
const conversations = new Map<string, CompanionBackend>()
const speaker = import.meta.client ? new Speaker() : null
/** What every Mimo is working on, by desk. */
const turns = new Map<string, AbortController>()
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
/** Projects and copies whose review was brought back already. */
const reviewed = new Set<string>()
/** What the server still knows of the jobs from before a reload, by desk. */
const missed = new Map<string, Unfinished>()

/** Remembers across visits that the microphone was left on. */
const MICROPHONE = 'mimo-microphone'
/** Remembers the project: for this tab, and the last one for a new tab. */
const PROJECT = 'mimo-project'
/** Remembers which Mimo you were with, for this tab. */
const DESK = 'mimo-desk'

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
    watch(() => free.value.map(({ id }) => id).join(), (ids, _, onCleanup) => {
      if (!ids) return
      // A beat, so you can see how the last one ended.
      const beat = setTimeout(() => free.value.forEach(desk => void takeNext(desk)), 400)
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
        for (const desk of status.desks) addDesk(desk)
        const last = workspace.desks.find(({ id }) => id === sessionStorage.getItem(DESK))
        if (last) workspace.deskId = last.id
        // The others go on behind your back.
        for (const desk of workspace.desks) if (!workspace.isHere(desk)) void goOn(desk)
        await goOnWith(workspace.desk)
      }
    }
    else workspace.connection = 'demo'
    if (workspace.voice && localStorage.getItem(MICROPHONE)) await resumeListening()
  }

  /** After a reload: brings back the review you were on, and whatever Mimo was still doing for you. */
  async function goOnWith(desk: Desk) {
    const { project } = desk
    if (!project) return
    reviewed.add(project.id)
    const review = await saved.load(project.id)
    // You may have been quicker.
    if (!workspace.isHere(desk) || desk.project?.id !== project.id) return void goOn(desk)
    if (review) {
      walks.sessions[project.id] ??= review.progress?.session
      void walk.goBackTo(review)
    }
    void goOn(desk)
  }

  /** Picks up what a Mimo was doing when the page was reloaded. */
  async function goOn(desk: Desk) {
    const left = desk.project && !desk.busy && (unfinishedTurn(desk.project.id) ?? missed.get(desk.id))
    missed.delete(desk.id)
    if (left) await resume(left, desk)
  }

  function converse(place: string) {
    const memory = {
      get session() { return walks.sessions[place] },
      set session(id) { walks.sessions[place] = id },
    }
    if (!conversations.has(place)) conversations.set(place, createClaudeCompanion(place, memory))
  }
  const backendOf = (desk: Desk) => (desk.project && conversations.get(desk.project.id)) || samples

  /** Green goes to work in a project, in your own folder. */
  function workIn(project: ProjectInfo) {
    converse(project.id)
    workspace.desks[0]!.project = project
    sessionStorage.setItem(PROJECT, project.id)
    localStorage.setItem(PROJECT, project.id)
  }

  /** Goes over to another project. What is on stage goes into the drawers of the one it belongs to. */
  function switchProject(project: ProjectInfo) {
    // Leaving halfway through a change would stop it there. And a copy is a copy of one project.
    if (workspace.busy || workspace.desk.copyOf || project.id === workspace.project?.id) return
    hush()
    said = ''
    workspace.messages = []
    workspace.desk.toShow = []
    void clearStage()
    workIn(project)
    workspace.say(phrases.value.switched(project.name))
    if (!reviewed.has(project.id)) void goOnWith(workspace.desk)
  }

  /** Puts a Mimo with a job next to the others. */
  function addDesk({ id, color, title, project, session, turn }: Omit<DeskInfo, 'project'> & { project?: ProjectInfo }) {
    if (project) {
      converse(id)
      walks.sessions[id] ??= session
      if (turn) missed.set(id, { id: turn, project: id })
    }
    workspace.desks.push(createDesk({ id, color, title, copyOf: project?.id, project: project ? { ...project, id } : null }, phrases.value.newHere))
    return workspace.desks.at(-1)!
  }

  /** You stop looking at the Mimo in front of you. It goes on with what it was doing. */
  function lookAway() {
    hush()
    said = ''
    unanswered = firstHalf = null
    // Half a sentence was not meant for the next one.
    if (workspace.hearing) workspace.draft = ''
    workspace.hearing = false
    workspace.popover = null
    workspace.desk.pose = mascot.state
  }

  function showAll() {
    if (workspace.overview) return
    lookAway()
    workspace.overview = true
  }

  /** Another Mimo comes to stand in front of you, with what it made in the meantime. */
  async function goTo(id: string) {
    const desk = workspace.desks.find(desk => desk.id === id)
    if (!desk || workspace.isHere(desk)) return
    const visit = ++visits
    const same = desk === workspace.desk
    if (!workspace.overview) lookAway()
    workspace.popover = null
    if (!same) {
      // Gone again before it showed anything: what it had for you last time still stands.
      if (arriving !== workspace.desk) workspace.desk.left = artifacts.heldId ?? artifacts.panels.findLast(({ phase }) => phase !== 'leaving')?.id
      arriving = desk
      void clearStage()
      workspace.deskId = id
      workspace.overview = false
      sessionStorage.setItem(DESK, id)
      setState(desk.busy ? desk.pose : 'IDLE')
    }
    workspace.overview = false
    if (desk.busy) setState(desk.pose)
    else rest()

    // First you see who it is, and then what it has for you.
    if (!same && !mascot.reducedMotion) await new Promise(resolve => setTimeout(resolve, 380 / mascot.tempo))
    if (visit !== visits || !workspace.isHere(desk)) return
    arriving = null

    const { news } = desk
    desk.news = null
    const shows = desk.toShow.splice(0)
    // Something new goes before the review you were on. That one comes back the next time you are here.
    if (!shows.length && desk.project && !reviewed.has(desk.project.id)) void goOnWith(desk)
    // The last thing goes in your hands. Whatever came before it is in the drawers already.
    for (const [index, event] of shows.entries()) {
      if (!workspace.isHere(desk)) {
        desk.toShow.unshift(...shows.slice(index))
        return
      }
      if (event.type === 'walk' || index === shows.length - 1) await dispatch(event, desk, true)
    }
    const left = desk.left && artifacts.byId.get(desk.left)
    desk.left = undefined
    if (!shows.length && left) await present(left, true)
    if (workspace.isHere(desk) && !desk.busy && news === 'done' && !artifacts.heldId) setState('SUCCESS')
  }

  /** The colour of the next Mimo, if there is one left. */
  const nextColor = computed(() => COLORS.find(color => !workspace.desks.some(desk => desk.color === color)))

  /** Gives a job to a Mimo that has none yet. It starts right away, and you stay where you are. */
  async function begin(request: Pick<CompanionRequest, 'text' | 'attachments'>, project = workspace.desks[0]!.project?.id, spoken = false) {
    const color = nextColor.value
    const title = titleOf(request.text) || request.attachments[0]?.name.slice(0, 40)
    if (!color || !title || workspace.opening) return false
    workspace.opening = true
    workspace.openingProblem = ''
    try {
      const desk = addDesk(workspace.connection === 'connected'
        ? await $fetch<DeskInfo>('/api/desks', { method: 'POST', body: { project, title } })
        : { id: crypto.randomUUID(), color, title })
      if (desk.project) reviewed.add(desk.project.id)
      void ask(desk, request, spoken)
      return true
    } catch (error) {
      const { statusCode } = error as { statusCode?: number }
      workspace.openingProblem = phrases.value.ui.noDesk[statusCode === 422 ? 'git' : statusCode === 409 ? 'full' : statusCode === 507 ? 'copy' : 'other']
      return false
    } finally {
      workspace.opening = false
    }
  }

  /** Ends a job. What was not taken over is thrown away with the copy. */
  async function endDesk(desk: Desk) {
    if (desk.id === MINE) return
    cancel(desk)
    if (desk.project) await $fetch(`/api/desks/${desk.id}`, { method: 'DELETE' })
    if (desk === workspace.desk) await goTo(MINE)
    artifacts.forgetProject(desk.id)
    conversations.delete(desk.id)
    workspace.desks = workspace.desks.filter(({ id }) => id !== desk.id)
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
  async function dispatch(event: CompanionEvent, desk = workspace.desk, quick = false) {
    if (event.type === 'state') desk.pose = event.state
    if (event.type === 'present' && !event.artifact.project) artifacts.makers[event.artifact.id] = desk.id
    if (!workspace.isHere(desk)) return behindYou(event, desk)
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
        await present(event.artifact, quick)
        break
      case 'update':
        // You may have thrown it away in the meantime.
        if (artifacts.byId.has(event.artifact.id)) artifacts.add(event.artifact)
        break
      case 'walk':
        aside = null
        if (workspace.caption.tone === 'activity') workspace.say('')
        await walk.begin(event.walk, quick)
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

  /** The same for a Mimo you are not looking at. It keeps quiet, and holds on to what it made until you are there. */
  function behindYou(event: CompanionEvent, desk: Desk) {
    switch (event.type) {
      case 'say':
        workspace.log('companion', event.text, false, desk)
        workspace.say(event.text, 'reply', desk)
        break
      case 'activity':
        workspace.say(event.text, 'activity', desk)
        break
      case 'present':
      case 'walk':
        if (event.type === 'present') artifacts.add(event.artifact)
        desk.toShow.push(event)
        break
      case 'update':
        if (artifacts.byId.has(event.artifact.id)) artifacts.add(event.artifact)
        break
      case 'comment':
        review.answer(event)
        break
      case 'finished':
        walk.finished(event)
        break
      case 'ask':
        desk.questions.push(event.question)
        workspace.log('companion', phrases.value.mayI, false, desk)
        workspace.say(phrases.value.mayI, 'reply', desk)
        break
      case 'failed':
        workspace.say(phrases.value.failed, 'reply', desk)
        desk.pose = 'ERROR'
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
    const desk = workspace.desk
    const mine = turns.get(desk.id)
    await speaker.quiet
    if (mine !== turns.get(desk.id)) return
    if (!workspace.isHere(desk)) return workspace.say(text, 'reply', desk)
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

  function cancel(desk = workspace.desk) {
    turns.get(desk.id)?.abort(new DOMException('Cancelled', 'AbortError'))
    turns.delete(desk.id)
    artifacts.restSteps(desk.project?.id)
    desk.busy = false
    desk.questions = []
    review.letGo(desk.project?.id)
    if (desk !== workspace.desk) return
    unanswered = null
    hush()
  }

  /** Says whether Mimo may do what it asked. */
  async function answer(question: Question, reply: Answer, desk = workspace.desk) {
    if (workspace.speaking && workspace.isHere(desk)) hush()
    await backendOf(desk).answer?.(question.id, reply)
    desk.questions = desk.questions.filter(({ id }) => id !== question.id)
  }

  /** Has a Mimo work on a request, whether you are looking at it or not. */
  function ask(desk: Desk, { text, attachments }: Pick<CompanionRequest, 'text' | 'attachments'>, spoken = false) {
    workspace.log('user', text || attachments.map(a => a.name).join(', '), spoken, desk)
    const request = { text, attachments, spoken, language: language.value }
    return perform(signal => backendOf(desk).respond(request, signal), phrases.value.thinking, undefined, desk)
  }

  async function send(spoken = false) {
    let text = workspace.draft.trim()
    let { attachments } = workspace
    if (!text && !attachments.length) return
    // With all of them in front of you, it is a job for a new one.
    if (workspace.overview) {
      workspace.hearing = false
      if (!await begin({ text, attachments }, undefined, spoken)) return
      workspace.draft = ''
      workspace.attachments = []
      return
    }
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

    workspace.draft = ''
    workspace.attachments = []
    await ask(workspace.desk, { text, attachments }, spoken)
  }

  /** Every Mimo that has its hands free, and a comment in line. */
  const free = computed(() => workspace.desks.filter((desk) => {
    if (desk.busy || !review.nextOf(desk.project?.id)) return false
    // Samples belong to no project, so those are for the one you are with.
    return workspace.isHere(desk) ? !workspace.hearing && !workspace.speaking : !!desk.project
  }))

  /** Deals with the next comment in line. Unlike a message, a comment never interrupts what Mimo is doing. */
  async function takeNext(desk: Desk) {
    const comment = review.nextOf(desk.project?.id)
    if (!comment || !free.value.includes(desk)) return
    const { text } = comment.messages.at(-1)!
    const diff = comment.diff && artifacts.byId.get(comment.diff)
    const files = walks.partOf(comment.part)?.files ?? (diff && diff.type === 'git-diff' ? parseUnifiedDiff(diff.data.patch).map(file => file.path) : [])
    comment.status = 'working'
    workspace.log('user', text, false, desk)

    const by = review.homeOf(comment)?.isDemo ? samples : backendOf(desk)
    const request = { text, attachments: [], spoken: false, language: language.value, comment: { ...comment, files } }
    wrapUp(comment, await perform(signal => by.respond(request, signal), phrases.value.remark, undefined, desk), desk)
  }

  /** Has Mimo put your verdict on the pull request, with what is still open. How that goes there is up to Claude. */
  async function finishReview(id: string, ending: Ending) {
    const mine = walks.walks[id]
    if (!mine || workspace.busy) return
    if (mine.isDemo) return workspace.say(phrases.value.sampleSend)
    const backend = backendOf(workspace.desk)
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
  async function resume({ id, comment: about }: Unfinished, desk: Desk) {
    const { resume } = backendOf(desk)
    if (!resume) return
    const comment = about ? review.find(about) : undefined
    if (comment) {
      comment.status = 'working'
      if (workspace.isHere(desk)) review.paused = false
    }
    const ended = await perform(signal => resume(id, signal), phrases.value.thinking, phrases.value.interrupted, desk)
    if (comment) wrapUp(comment, ended, desk)
  }

  /** A comment has had its turn. Makes sure it is not left hanging. */
  function wrapUp(comment: ReviewComment, { outcome, said }: Ended, desk: Desk) {
    if (outcome === 'stopped') return
    // It said something, but did not put it with the comment.
    if (comment.status === 'working' && outcome === 'done' && said) review.answer({ id: comment.id, text: said, fixed: false })
    // Trying again by itself could go on forever, so that is up to you.
    if (comment.status === 'working' || outcome === 'failed') review.pause(desk.project?.id)
    else if (workspace.isHere(desk) && !review.queue.length && comment.status === 'fixed') setState('SUCCESS')
  }

  /** Goes on with the comments after a stop. */
  function carryOn() {
    review.paused = false
  }

  /** Has a backend work on one request, and lets everything it reports happen on stage. */
  async function perform(work: (signal: AbortSignal) => AsyncIterable<CompanionEvent>, opening: string, problem?: string, desk = workspace.desk): Promise<Ended> {
    const controller = new AbortController()
    turns.set(desk.id, controller)
    let said = ''
    let failed = false
    desk.busy = true
    desk.news = null
    desk.pose = 'THINKING'
    if (workspace.isHere(desk)) {
      release()
      setState('THINKING')
    }
    workspace.say(opening, 'activity', desk)

    try {
      // Mimo can talk while handing something over. Only what would change its pose has to wait for its hands.
      let hands: Promise<void> = Promise.resolve()
      const update = (artifact: Artifact) => { if (!controller.signal.aborted) void dispatch({ type: 'update', artifact }, desk) }
      for await (const event of ahead(work(controller.signal), update)) {
        if (controller.signal.aborted) return { outcome: 'stopped', said }
        if (event.type === 'say') said = event.text
        if (event.type === 'failed') failed = true
        const handsOver = event.type === 'present' || event.type === 'walk'
        if (event.type === 'say' || event.type === 'ask' || handsOver || (event.type === 'state' && event.state === 'WORKING')) settled()
        if (handsOver) {
          await hands
          if (controller.signal.aborted) return { outcome: 'stopped', said }
          hands = dispatch(event, desk)
        }
        else if (event.type === 'state') hands = hands.then(() => (controller.signal.aborted ? undefined : dispatch(event, desk)))
        else await dispatch(event, desk)
      }
      await hands
      // Whatever it was busy with is over, even if nothing was handed over.
      if (controller.signal.aborted) return { outcome: 'stopped', said }
      if (!workspace.isHere(desk)) leaveNews(failed ? 'failed' : 'done')
      else if (['THINKING', 'WORKING'].includes(mascot.state)) rest()
      return { outcome: failed ? 'failed' : 'done', said }
    } catch (error) {
      if (controller.signal.aborted) return { outcome: 'stopped', said }
      console.error(error)
      await dispatch({ type: 'failed' }, desk)
      if (problem) workspace.say(problem, 'reply', desk)
      if (!workspace.isHere(desk)) leaveNews('failed')
      return { outcome: 'failed', said }
    } finally {
      if (turns.get(desk.id) === controller) {
        turns.delete(desk.id)
        artifacts.restSteps(desk.project?.id)
        settled()
        desk.busy = false
        desk.questions = []
      }
    }

    /** Something came of it, so going on talking is a new request. */
    function settled() {
      if (desk === workspace.desk) unanswered = null
    }
    function leaveNews(news: Desk['news']) {
      desk.news = news
      desk.pose = 'IDLE'
      // Nothing is going on any more, also if it never said how it went.
      if (desk.caption.tone === 'activity') workspace.say(phrases.value.ready, 'reply', desk)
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
    goOn: carryOn,
    goTo,
    showAll,
    nextColor,
    begin,
    ask,
    endDesk,
    finishReview,
    toggleListening,
    learnVoice,
  }
}
