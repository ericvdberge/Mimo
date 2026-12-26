import { gsap } from 'gsap'
import type { PresentationTiming } from '~/config/motion'
import type { MascotAction, MascotEngine } from '~/lib/mascot/MascotEngine'
import type { Rect } from '~/lib/stage/layout'
import type { PanelFrame, Stage } from '~/lib/stage/Stage'
import type { ArtifactType } from '~/types/artifact'

export interface PresentationContext {
  stage: Stage
  engine: MascotEngine
  frame: PanelFrame
  timing: PresentationTiming
  /** Where the panel should come to rest. Read late, so a resize mid-way still lands right. */
  target: () => Rect
  /** The mascot steps aside to make room. */
  onOffer: () => void
  /** The prop has become the HTML panel. */
  onHandoff: () => void
}

type Timeline = gsap.core.Timeline
type Act = (tl: Timeline, action: MascotAction, t: PresentationTiming) => void

/** Everything back to neutral, so an interrupted performance never leaks into the next one. */
export function resetAction(action: MascotAction) {
  for (const side of [action.left, action.right]) Object.assign(side, { free: 0, prop: 0, panel: 0 })
  Object.assign(action.prop, { x: 0, y: 0.56, z: 0.3, rx: 0, ry: 0, rz: 0, scale: 0, open: 0, opacity: 1 })
  Object.assign(action, { offer: 1, pocket: 0, turn: 0, lift: 0, squash: 0, lookPocket: 0, lookProp: 0, lookPanel: 0 })
}

/** Right hand finds the pocket, digs around, and closes on something. */
const reachIntoPocket: Act = (tl, a, t) => {
  Object.assign(a.right, { x: -0.07, y: 0.7, z: 0.42 })
  tl.to(a, { lookPocket: 1, duration: t.reach, ease: 'power2.out' }, 0)
    .to(a.right, { free: 1, duration: t.reach, ease: 'power2.inOut' }, 0)
    .to(a.right, { x: -0.01, y: 0.49, z: 0.285, duration: t.reach * 0.6, ease: 'power2.in' }, t.reach * 0.85)
    .to(a, { pocket: 1, duration: t.reach * 0.5, ease: 'power2.out' }, t.reach * 1.1)
    .addLabel('dig', t.reach * 1.45)
    .to(a.right, { x: 0.04, duration: t.rummage / 4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 'dig')
    .to(a, { squash: -0.025, duration: t.rummage / 4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 'dig')
    .set(a.prop, { x: 0, y: 0.53, z: 0.28, scale: 0.12 }, `dig+=${t.rummage}`)
    .addLabel('pull', `dig+=${t.rummage}`)
}

/** Lifts the prop to chest height and brings the second hand to it. */
const liftWithBothHands: Act = (tl, a, t) => {
  tl.to(a.prop, { y: 0.76, z: 0.44, scale: 0.3, duration: t.pull, ease: 'power2.out' }, 'pull')
    .to(a.right, { prop: 1, duration: t.pull * 0.6, ease: 'power2.out' }, 'pull')
    .to(a, { pocket: 0, duration: t.pull, ease: 'back.out(2)' }, 'pull+=0.1')
    .to(a, { lookPocket: 0, lookProp: 1, duration: t.pull, ease: 'power2.inOut' }, 'pull')
    .addLabel('lift', `pull+=${t.pull * 0.85}`)
    .to(a.left, { prop: 1, duration: t.lift * 0.7, ease: 'power2.inOut' }, 'lift')
    .to(a.prop, { y: 0.72, z: 0.56, scale: 1, rx: -0.12, duration: t.lift, ease: 'back.out(1.5)' }, 'lift')
    .to(a, { lift: 0.07, duration: t.lift * 0.4, ease: 'power2.out', yoyo: true, repeat: 1 }, 'lift+=0.08')
    .to(a, { lookProp: 0, duration: 0.3 }, `lift+=${t.lift * 0.8}`)
    .addLabel('ready', `lift+=${t.lift}`)
}

const ACTS: Record<ArtifactType, Act> = {
  /** Pocket, small screen, both hands. */
  'video'(tl, a, t) {
    reachIntoPocket(tl, a, t)
    liftWithBothHands(tl, a, t)
  },

  /** Produces a folded sheet from behind its back, then opens it. */
  'git-diff'(tl, a, t) {
    Object.assign(a.right, { x: -0.3, y: 0.5, z: -0.24 })
    Object.assign(a.prop, { x: -0.36, y: 0.52, z: -0.2, scale: 0.34, ry: -0.9 })
    tl.set(a.prop, { scale: 0 }, 0)
      .to(a.right, { free: 1, duration: t.reach * 1.2, ease: 'power2.inOut' }, 0)
      .to(a, { turn: -0.22, squash: -0.02, duration: t.reach * 1.2, ease: 'power2.inOut' }, 0)
      .addLabel('pull', t.reach * 1.35)
      .set(a.prop, { scale: 0.34 }, 'pull')
      .to(a.right, { prop: 1, duration: 0.14 }, 'pull')
      .to(a.prop, { x: -0.5, y: 0.74, z: 0.2, scale: 0.6, ry: -0.4, duration: t.pull, ease: 'power1.in' }, 'pull')
      .to(a, { lookProp: 1, duration: t.pull, ease: 'power2.out' }, 'pull')
      .to(a.prop, { x: 0, y: 0.72, z: 0.55, scale: 1, ry: 0, rx: -0.12, duration: t.lift, ease: 'power2.out' }, `pull+=${t.pull}`)
      .to(a, { turn: 0, squash: 0, duration: t.lift, ease: 'back.out(1.8)' }, `pull+=${t.pull}`)
      .addLabel('open', `pull+=${t.pull + t.lift * 0.72}`)
      .to(a.left, { prop: 1, duration: t.lift * 0.6, ease: 'power2.inOut' }, `pull+=${t.pull + t.lift * 0.2}`)
      .to(a.prop, { open: 1, duration: 0.5, ease: 'back.out(1.3)' }, 'open')
      .to(a, { lookProp: 0, duration: 0.3 }, 'open+=0.3')
      .addLabel('ready', 'open+=0.45')
  },

  /** Holds a photo up high in one hand, like a proud photographer. */
  'screenshot'(tl, a, t) {
    reachIntoPocket(tl, a, t)
    Object.assign(a.left, { x: 0.36, y: 0.52, z: 0.18 })
    tl.to(a.prop, { x: 0.1, y: 0.74, z: 0.48, scale: 0.4, duration: t.pull, ease: 'power2.out' }, 'pull')
      .to(a.right, { prop: 1, duration: t.pull * 0.5 }, 'pull')
      .to(a, { pocket: 0, duration: t.pull, ease: 'back.out(2)' }, 'pull+=0.1')
      .to(a, { lookPocket: 0, lookProp: 1, duration: t.pull }, 'pull')
      .to(a.left, { prop: 1, duration: t.pull * 0.8, ease: 'power2.inOut' }, `pull+=${t.pull * 0.4}`)
      .addLabel('lift', `pull+=${t.pull}`)
      .to(a.right, { prop: 0, free: 0, duration: t.lift, ease: 'power2.inOut' }, 'lift')
      .to(a.prop, { x: 0.66, y: 1.06, z: 0.5, scale: 1, duration: t.lift * 1.15, ease: 'back.out(1.4)' }, 'lift')
      .to(a, { lift: 0.09, squash: 0.03, duration: t.lift, ease: 'back.out(2)' }, 'lift')
      .to(a.prop, { rz: 0.09, duration: 0.13, ease: 'sine.inOut', yoyo: true, repeat: 3 }, `lift+=${t.lift * 1.05}`)
      .to(a, { lookProp: 0, duration: 0.3 }, `lift+=${t.lift}`)
      .addLabel('ready', `lift+=${t.lift * 1.1 + 0.42}`)
      .to(a, { lift: 0, squash: 0, duration: 0.4 }, 'ready')
  },

  /** A report card. The ticks land one after another before it is offered. */
  'test-results'(tl, a, t) {
    reachIntoPocket(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a, { lookProp: 1, duration: 0.2 }, 'ready')
      .to(a.prop, { open: 1, duration: 0.75, ease: 'none' }, 'ready')
      .to(a.prop, { y: 0.9, rz: -0.04, duration: 0.34, ease: 'back.out(2.4)' }, 'ready+=0.72')
      .to(a, { lookProp: 0, lift: 0.08, duration: 0.24, ease: 'power2.out' }, 'ready+=0.72')
      .to(a, { lift: 0, duration: 0.3, ease: 'power2.in' }, 'ready+=0.98')
      .addLabel('done', 'ready+=1.08')
  },

  /** Tosses a tiny window into the air and catches it at full size. */
  'live-preview'(tl, a, t) {
    reachIntoPocket(tl, a, t)
    tl.to(a.prop, { y: 0.72, z: 0.5, scale: 0.26, duration: t.pull * 0.8, ease: 'power2.out' }, 'pull')
      .to(a.right, { prop: 1, duration: t.pull * 0.5 }, 'pull')
      .to(a, { pocket: 0, duration: t.pull, ease: 'back.out(2)' }, 'pull+=0.1')
      .to(a, { lookPocket: 0, lookProp: 1, duration: t.pull }, 'pull')
      .addLabel('toss', `pull+=${t.pull * 0.9}`)
      .to(a, { squash: -0.06, duration: 0.14, ease: 'power2.out' }, 'toss-=0.1')
      .to(a, { squash: 0.03, duration: 0.2, ease: 'power2.out' }, 'toss+=0.04')
      .set(a.right, { x: -0.3, y: 0.86, z: 0.46 }, 'toss')
      .set(a.left, { x: 0.3, y: 0.86, z: 0.46 }, 'toss')
      .to(a.right, { prop: 0, free: 1, duration: 0.16 }, 'toss+=0.04')
      .to(a.left, { free: 1, duration: 0.3, ease: 'power2.out' }, 'toss')
      .to(a.prop, { y: 1.76, z: 0.78, duration: 0.42, ease: 'power2.out' }, 'toss')
      .to(a.prop, { y: 0.73, z: 0.56, duration: 0.4, ease: 'power2.in' }, 'toss+=0.42')
      .to(a.prop, { ry: Math.PI * 2, scale: 1, duration: 0.82, ease: 'power1.inOut' }, 'toss')
      .to([a.left, a.right], { prop: 1, duration: 0.12 }, 'toss+=0.74')
      .to(a, { squash: -0.07, duration: 0.1, ease: 'power2.out' }, 'toss+=0.82')
      .to(a.prop, { y: 0.69, rx: -0.12, duration: 0.14, ease: 'power2.out' }, 'toss+=0.82')
      .to(a, { squash: 0, lookProp: 0, duration: 0.4, ease: 'back.out(2.5)' }, 'toss+=0.94')
      // A full turn looks the same as none, and the offer should not wind it back.
      .set(a.prop, { ry: 0 }, 'toss+=0.97')
      .addLabel('ready', 'toss+=1.15')
  },

  /** Unrolls a note from the top. */
  'activity'(tl, a, t) {
    reachIntoPocket(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a.prop, { y: 0.84, duration: 0.4, ease: 'power2.out' }, 'ready-=0.2')
      .to(a.prop, { open: 1, duration: 0.55, ease: 'bounce.out' }, 'ready')
      .addLabel('done', 'ready+=0.5')
  },
}

/** Puts the HTML panel exactly over the prop, so the swap is a change of material, not of place. */
function matchFrameToProp({ stage, engine, frame, target }: PresentationContext) {
  const rect = target()
  frame.w = rect.w
  frame.h = rect.h
  const corners = engine.propFrame()
  if (!corners || !stage.lens) return
  const c = stage.lens.project(corners.center)
  const r = stage.lens.project(corners.right)
  const t = stage.lens.project(corners.top)
  const width = Math.hypot(r.x - c.x, r.y - c.y) * 2
  const height = Math.hypot(t.x - c.x, t.y - c.y) * 2
  frame.x = c.x - rect.w / 2
  frame.y = c.y - rect.h / 2
  frame.scale = Math.min(width / rect.w, height / rect.h) * 1.04
  frame.rz = (Math.atan2(r.y - c.y, r.x - c.x) * 180) / Math.PI
}

/** How each panel unfolds as it grows. Values are where it starts from, in degrees. */
const UNFOLD: Record<ArtifactType, { rx: number; ry: number }> = {
  'video': { rx: 0, ry: 0 },
  'git-diff': { rx: 0, ry: -52 },
  'screenshot': { rx: 0, ry: 0 },
  'test-results': { rx: 34, ry: 0 },
  'live-preview': { rx: 0, ry: 24 },
  'activity': { rx: -58, ry: 0 },
}

/** The full performance: the act for this kind of artifact, the offer, and the handover to HTML. */
export function buildPresentation(type: ArtifactType, context: PresentationContext): Timeline {
  const { engine, frame, timing: t, target } = context
  const { action } = engine
  resetAction(action)
  action.offer = 0
  Object.assign(frame, { opacity: 0, held: 0, rx: 0, ry: 0, rz: 0 })

  const tl = gsap.timeline()
  ACTS[type](tl, action, t)

  // Offer: a beat of eye contact, then it turns and holds the thing out.
  const high = type === 'screenshot'
  tl.addLabel('offer', `>-0.05`)
    .call(context.onOffer, undefined, 'offer')
    .to(action, { offer: 1, duration: t.offer + t.beat, ease: 'power2.inOut' }, 'offer')
    .to(action.prop, {
      x: high ? 0.68 : 0.34,
      y: high ? 1.03 : 0.8,
      z: 0.52,
      ry: 0.12,
      rz: 0,
      rx: -0.04,
      duration: t.offer,
      ease: 'power2.inOut',
    }, `offer+=${t.beat}`)

  // Handover: same place, same size, different material.
  tl.addLabel('handoff', `offer+=${t.beat + t.offer}`)
    .call(() => {
      matchFrameToProp(context)
      frame.rx = UNFOLD[type].rx
      frame.ry = UNFOLD[type].ry
      context.onHandoff()
      const rect = target()
      const grow = gsap.timeline()
      // The canvas is in front, so the prop has to be gone before the panel starts to grow.
      grow.to(frame, { opacity: 1, duration: 0.07, ease: 'none' }, 0)
        .to(action.prop, { opacity: 0, duration: 0.09, ease: 'none' }, 0.05)
        .to(frame, { x: rect.x, y: rect.y, duration: t.expand, ease: 'power4.out' }, 0.1)
        .to(frame, { scale: 1, duration: t.expand, ease: 'power4.out' }, 0.1)
        .to(frame, { rx: 0, ry: 0, rz: 0, duration: t.expand * 1.05, ease: 'back.out(1.25)' }, 0.1)
        .to(action.left, { panel: 1, duration: 0.34, ease: 'power2.out' }, 0.02)
        .to(action.right, { panel: 1, duration: 0.42, ease: 'power2.out' }, 0.02)
        .to([action.left, action.right], { prop: 0, free: 0, duration: 0.3 }, 0.2)
        .to(action, { lookPanel: 1, duration: 0.25 }, 0.02)
        .to(action, { lookPanel: 0, duration: 0.5, ease: 'power2.inOut' }, 0.85)
        .to(frame, { held: 1, duration: 0.6, ease: 'power1.inOut' }, 0.45)
      tl.add(grow, tl.time())
    }, undefined, 'handoff')
    // Reserves the time the nested timeline needs, so onComplete waits for it.
    .to({}, { duration: t.expand + 0.55 }, 'handoff+=0.01')
  return tl
}

/** No performance: the panel arrives in place and the mascot simply holds it. */
export function buildReducedPresentation(context: PresentationContext): Timeline {
  const { engine, frame, timing: t, target } = context
  const { action } = engine
  resetAction(action)
  context.onOffer()
  const rect = target()
  Object.assign(frame, { ...rect, scale: 0.985, rx: 0, ry: 0, rz: 0, opacity: 0, held: 0 })
  return gsap.timeline()
    .call(context.onHandoff, undefined, 0.01)
    .to(frame, { opacity: 1, scale: 1, duration: t.reduced, ease: 'power1.out' }, 0.02)
    .to([action.left, action.right], { panel: 1, duration: t.reduced }, 0.02)
}

/** The panel shrinks back into the pocket. */
export function buildDismissal(stage: Stage, frame: PanelFrame, timing: PresentationTiming, reduced: boolean): Timeline {
  const tl = gsap.timeline()
  const { engine, lens } = stage
  if (!engine || !lens || reduced) {
    return tl.to(frame, { opacity: 0, scale: 0.985, held: 0, duration: 0.18, ease: 'power1.in' })
  }
  const pocket = lens.project(engine.pocketPosition())
  const { action } = engine
  tl.to(frame, {
    x: pocket.x - frame.w / 2,
    y: pocket.y - frame.h / 2,
    scale: 0.04,
    held: 0,
    rz: 5,
    duration: timing.dismiss,
    ease: 'power3.in',
  }, 0)
    .to(frame, { opacity: 0, duration: 0.12, ease: 'none' }, timing.dismiss - 0.11)
    .to(action, { pocket: 0.9, duration: 0.16, ease: 'power2.out' }, timing.dismiss - 0.16)
    .to(action, { pocket: 0, duration: 0.5, ease: 'elastic.out(1, 0.5)' }, timing.dismiss + 0.04)
    .to(action, { lookPocket: 0.8, duration: 0.24 }, timing.dismiss * 0.4)
    .to(action, { lookPocket: 0, duration: 0.4 }, timing.dismiss + 0.34)
  return tl
}
