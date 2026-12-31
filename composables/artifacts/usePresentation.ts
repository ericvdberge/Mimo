import { gsap } from 'gsap'
import type { Artifact } from '#shared/artifact'
import { PRESENTATION_TIMING, SHOW_PACE } from '~/composables/mascot/motion'
import { buildDismissal, buildPresentation, buildReducedPresentation, buildReturn, resetAction } from './choreography'
import { layoutStage, type Rect, type StageLayout } from './layout'

interface Show {
  id: string
  timeline: gsap.core.Timeline
  finish: () => void
}

const layout = shallowRef<StageLayout | null>(null)
/** Panels that exist but have not been offered yet, so the stage makes no room for them. */
const waiting = new Set<string>()
/** Where a dragged panel goes back to after being expanded. */
const returnTo = new Map<string, Rect>()
let show: Show | null = null
const place = { x: 0, y: 0, z: 0 }

/**
 * Directs the show. It decides who stands where, runs the GSAP timelines, and
 * tells the stores what happened. Components call it; it never touches markup.
 */
export function usePresentation() {
  const stage = useStage()
  const artifacts = useArtifactsStore()
  const mascot = useMascotStore()
  const workspace = useWorkspaceStore()
  const phrases = usePhrases()
  const { setState, rest } = useMascot()

  const still = () => mascot.reducedMotion || !stage.engine

  function computeLayout() {
    return layoutStage({
      width: stage.width,
      height: stage.height,
      unit: stage.pixelsPerUnit,
      panels: artifacts.panels
        .filter(p => p.phase !== 'leaving' && !waiting.has(p.id))
        .map(p => ({ id: p.id, type: artifacts.byId.get(p.id)!.type, dock: p.dock, expanded: p.expanded })),
    })
  }

  /** Recomputes the composition and moves everyone to their marks. */
  function relayout(animate = true) {
    const next = computeLayout()
    layout.value = next
    stage.arrangement = next.arrangement

    if (stage.engine && stage.lens) {
      stage.lens.unproject(next.mascot.x, next.mascot.ground, 0, place)
      stage.engine.setPlace(place.x, place.y, next.mascot.scale)
    }

    const duration = !animate || still() ? 0 : PRESENTATION_TIMING.relayout / mascot.tempo
    for (const panel of artifacts.panels) {
      if (panel.phase !== 'open' || waiting.has(panel.id)) continue
      const frame = stage.frame(panel.id)
      if (panel.dock === 'free') {
        // Placed by the user. Only step in when a smaller window has left it out of reach.
        const x = Math.min(Math.max(frame.x, 80 - frame.w), stage.width - 80)
        const y = Math.min(Math.max(frame.y, 8), stage.height - 60)
        if (x !== frame.x || y !== frame.y) gsap.to(frame, { x, y, duration, ease: 'power3.out', overwrite: 'auto' })
        continue
      }
      const rect = next.panels[panel.id]
      const hidden = next.hidden.includes(panel.id) || !rect
      gsap.to(frame, {
        ...(rect ?? {}),
        opacity: hidden ? 0 : 1,
        scale: hidden ? 0.96 : 1,
        duration,
        ease: 'power3.inOut',
        overwrite: 'auto',
      })
    }
  }

  function hold(id: string | null) {
    artifacts.heldId = id
    stage.heldId = id
    if (id) stage.focusId = id
  }

  /** Lets go of the panel without closing it. */
  function release() {
    const id = artifacts.heldId
    if (!id) return
    hold(null)
    gsap.to(stage.frame(id), { held: 0, duration: 0.3, overwrite: false })
    const action = stage.engine?.action
    if (action) gsap.to([action.left, action.right], { panel: 0, duration: 0.35, ease: 'power2.inOut', overwrite: true })
  }

  /** Skips to the end of the current performance: the panel is in place, and in hand if it had got that far. */
  function finishNow() {
    if (!show) return
    const { id, timeline, finish } = show
    timeline.kill()
    const frame = stage.frame(id)
    gsap.killTweensOf(frame)
    waiting.delete(id)
    const engine = stage.engine
    if (engine) {
      gsap.killTweensOf([engine.action, engine.action.left, engine.action.right, engine.action.prop])
      resetAction(engine.action)
      engine.setProp(null)
    }
    const panel = artifacts.panel(id)
    if (panel) {
      const rect = computeLayout().panels[id]
      const inHand = artifacts.heldId === id ? 1 : 0
      Object.assign(frame, rect ?? {}, { scale: 1, rx: 0, ry: 0, rz: 0, opacity: 1, held: inHand })
      if (engine) engine.action.left.panel = engine.action.right.panel = inHand
      panel.phase = 'open'
    }
    finish()
  }

  /** Older panels step aside: right moves left, left goes back in its drawer. */
  async function makeRoom(quick: boolean) {
    artifacts.panels.forEach((p) => { p.expanded = false })
    release()
    const narrow = layout.value?.arrangement === 'below'
    const docked = artifacts.panels.filter(p => p.dock !== 'free')
    const leaving = narrow ? docked : docked.filter(p => p.dock === 'left')
    for (const p of leaving) void putAway(p.id, true, quick)
    if (!narrow) docked.filter(p => p.dock === 'right').forEach((p) => { p.dock = 'left' })
    if (docked.length) relayout()
    if (leaving.length && !quick) await wait(110)
  }

  /**
   * The signature move. Resolves when the panel is open and in the mascot's hands.
   * The performance is for something new. What was in a drawer already comes out of it by itself: that is `quick`.
   */
  async function present(artifact: Artifact, quick = false) {
    quick ||= still()
    finishNow()
    // On its way into the drawer, but wanted again.
    if (artifacts.panel(artifact.id)?.phase === 'leaving') {
      gsap.killTweensOf(stage.frame(artifact.id))
      artifacts.close(artifact.id)
    }
    if (artifacts.panel(artifact.id)) {
      artifacts.add(artifact)
      return bringBack(artifact.id)
    }

    setState('PRESENTING')
    if (stage.engine && !quick) stage.engine.action.offer = 0
    artifacts.add(artifact)
    await makeRoom(quick)
    // You went on to another Mimo in the meantime, so it stays in the drawer.
    if (!artifacts.isHere(artifact)) return

    waiting.add(artifact.id)
    const panel = artifacts.open(artifact.id)
    const frame = stage.frame(artifact.id)
    // Let Vue mount the real component first, so the reveal never waits on it.
    await nextTick()

    const { engine } = stage
    if (!engine) {
      waiting.delete(artifact.id)
      panel.phase = 'open'
      stage.focusId = artifact.id
      const rect = computeLayout().panels[artifact.id]
      Object.assign(frame, rect ?? {}, { scale: 0.985, opacity: 0 })
      relayout()
      return
    }

    await new Promise<void>((resolve) => {
      const context = {
        stage,
        engine,
        frame,
        timing: PRESENTATION_TIMING,
        target: () => computeLayout().panels[artifact.id] ?? frame,
        onOffer: () => {
          waiting.delete(artifact.id)
          relayout()
        },
        onHandoff: () => hold(artifact.id),
      }
      const finish = () => {
        show = null
        resolve()
      }
      engine.setProp(quick ? null : artifact)
      const timeline = still() ? buildReducedPresentation(context) : quick ? buildReturn(artifact.type, context) : buildPresentation(artifact.type, context)
      timeline.timeScale(quick ? mascot.tempo : mascot.tempo * SHOW_PACE)
      timeline.eventCallback('onComplete', () => {
        panel.phase = 'open'
        engine.setProp(null)
        frame.held = 1
        // A resize during the performance would have moved the mark.
        relayout()
        finish()
      })
      show = { id: artifact.id, timeline, finish }
    })
  }

  /** Puts a panel back in its drawer. */
  async function putAway(id: string, quiet = false, quick = false) {
    const panel = artifacts.panel(id)
    if (!panel || panel.phase === 'leaving') return
    if (show?.id === id) finishNow()
    const wasHeld = artifacts.heldId === id
    if (wasHeld) release()
    panel.phase = 'leaving'
    panel.expanded = false
    returnTo.delete(id)

    const frame = stage.frame(id)
    gsap.killTweensOf(frame)
    if (!quiet) relayout()
    const dismissal = buildDismissal(stage, frame, artifacts.byId.get(id)!.type, PRESENTATION_TIMING, quick || still())
    await dismissal.timeScale(quick ? 1 : SHOW_PACE)
    // It may have been taken out again in the meantime.
    if (artifacts.panel(id) !== panel) return
    artifacts.close(id)

    if (quiet) return
    if (wasHeld && mascot.state === 'PRESENTING') rest()
    if (!artifacts.panels.length && !workspace.busy) workspace.say(phrases.value.stowed)
  }

  /** Puts everything away at once, such as when the work moves to another project. */
  async function clearStage() {
    const away = artifacts.panels.map(p => p.id).map(id => putAway(id, true, true))
    relayout()
    await Promise.all(away)
    if (!artifacts.panels.length && !workspace.busy && !workspace.hearing) rest()
  }

  function bringBack(id: string) {
    artifacts.raise(id)
  }

  /** Takes something out of its drawer again. */
  async function takeOut(id: string) {
    const artifact = artifacts.byId.get(id)
    if (!artifact) return
    // Whatever was said last, such as where it had been put, no longer fits.
    if (!workspace.busy && !workspace.speaking) workspace.say('')
    await present(artifact, true)
  }

  function toggleExpanded(id: string) {
    if (show?.id === id) finishNow()
    const panel = artifacts.panel(id)
    if (!panel || panel.phase !== 'open') return
    const expanding = !panel.expanded
    const frame = stage.frame(id)
    if (expanding && panel.dock === 'free') {
      returnTo.set(id, { x: frame.x, y: frame.y, w: frame.w, h: frame.h })
    }
    artifacts.setExpanded(id, expanding)
    if (expanding) {
      if (panel.dock === 'free') {
        // It takes the right-hand spot for as long as it is large.
        artifacts.panels.forEach((p) => { if (p.dock === 'right') p.dock = 'left' })
        panel.dock = 'right'
      }
      if (artifacts.heldId !== id) {
        release()
        hold(id)
        const action = stage.engine?.action
        if (action) gsap.to([action.left, action.right], { panel: 1, duration: 0.5, delay: 0.25, ease: 'power2.inOut', overwrite: true })
        gsap.to(frame, { held: 1, duration: 0.5, delay: 0.4 })
      }
      setState('PRESENTING')
    } else {
      const rect = returnTo.get(id)
      if (rect) {
        returnTo.delete(id)
        panel.dock = 'free'
        release()
        rest()
        gsap.to(frame, { ...rect, duration: still() ? 0 : PRESENTATION_TIMING.relayout, ease: 'power3.inOut', overwrite: 'auto' })
      }
    }
    relayout()
  }

  /** The user picks a panel up: from here it stays wherever they put it. */
  function pickUp(id: string) {
    if (show?.id === id) finishNow()
    const panel = artifacts.panel(id)
    if (!panel || panel.phase !== 'open' || panel.expanded) return false
    const frame = stage.frame(id)
    gsap.killTweensOf(frame)
    Object.assign(frame, { scale: 1, opacity: 1, rz: 0 })
    if (artifacts.heldId === id) {
      release()
      if (mascot.state === 'PRESENTING') rest()
    }
    artifacts.raise(id)
    if (panel.dock !== 'free') {
      panel.dock = 'free'
      relayout()
    }
    return true
  }

  return { layout, present, putAway, clearStage, takeOut, toggleExpanded, pickUp, relayout, release }
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
