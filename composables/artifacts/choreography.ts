import { gsap } from 'gsap'
import type { ArtifactType } from '#shared/artifact'
import { DRAWER_FOR, MASCOT_LOOK } from '~/composables/mascot/look'
import type { MascotAction, MascotEngine } from '~/composables/mascot/MascotEngine'
import type { PresentationTiming } from '~/composables/mascot/motion'
import type { Rect } from './layout'
import type { PanelFrame, Stage } from './Stage'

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
const ANGLE = -0.5

type Act = (tl: Timeline, action: MascotAction, t: PresentationTiming) => void

/** Everything back to neutral, so an interrupted performance never leaks into the next one. */
export function resetAction(action: MascotAction) {
  for (const side of [action.left, action.right]) Object.assign(side, { free: 0, handle: 0, prop: 0, panel: 0, grip: 0, over: 0 })
  Object.assign(action.prop, { x: 0, y: 1, z: 0.48, rx: 0, ry: 0, rz: 0, scale: 0, open: 0, opacity: 1 })
  Object.assign(action.drawers, { top: 0, middle: 0, bottom: 0 })
  Object.assign(action, { offer: 1, turn: 0, lean: 0, lift: 0, squash: 0, lookDrawer: 0, lookProp: 0, lookPanel: 0 })
}

/** Starts clean, even if Mimo was still putting something away. The drawer it was using shuts by itself. */
function takeOver(action: MascotAction) {
  gsap.killTweensOf([action, action.left, action.right, action.prop])
  resetAction(action)
}

/**
 * Takes the handle, pulls the drawer open, looks inside and rummages until it
 * has something. Ends at `pull`, with the thing still in the drawer.
 */
const openDrawer = (type: ArtifactType): Act => (tl, a, t) => {
  const name = (a.drawer = DRAWER_FOR[type])
  const y = MASCOT_LOOK.drawer.y[name]
  Object.assign(a.right, { x: -0.06, y: y + 0.3, z: 0.6 })
  tl.to(a, { lookDrawer: 1, duration: t.reach, ease: 'power2.out' }, 0)
    .to(a.right, { handle: 1, duration: t.reach, ease: 'power2.inOut' }, 0)
    // At an angle, so you can see how far the drawer comes out.
    .to(a, { turn: ANGLE, duration: t.reach * 1.2, ease: 'power2.inOut' }, 0)
    .addLabel('open', t.reach * 1.1)
    // Old drawers stick a little: it leans back, and then it gives.
    .to(a, { lean: -0.07, duration: t.open * 0.45, ease: 'power2.out' }, 'open-=0.06')
    .to(a.drawers, { [name]: 0.08, duration: 0.1, ease: 'sine.out' }, 'open')
    .to(a.drawers, { [name]: 1, duration: t.open, ease: 'back.out(1.7)' }, 'open+=0.12')
    .to(a, { lean: 0.02, duration: t.open, ease: 'power2.inOut' }, 'open+=0.16')
    .addLabel('dig', `open+=${0.12 + t.open * 0.8}`)
    // Up and over the edge, and in.
    .set(a.right, { free: 1 }, 'dig')
    .to(a.right, { handle: 0, over: 1, duration: 0.24, ease: 'power1.inOut' }, 'dig')
    .to(a.right, { y: y + 0.03, z: 0.46, duration: 0.18, ease: 'power2.in' }, 'dig+=0.2')
    .to(a.right, { x: 0.07, duration: t.rummage / 4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 'dig+=0.34')
    .to(a.drawers, { [name]: 0.95, duration: t.rummage / 4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, 'dig+=0.34')
    .addLabel('pull', `dig+=${0.34 + t.rummage}`)
    .set(a.prop, { x: 0, y: y + 0.02, z: 0.45, scale: 0.26 }, 'pull-=0.02')
    .to(a.right, { grip: 1, duration: 0.1 }, 'pull-=0.1')
}

/** Lifts it out, over the edge, and lets the drawer slam shut. */
const liftOut = (type: ArtifactType): Act => (tl, a, t) => {
  const name = DRAWER_FOR[type]
  tl.to(a.prop, { y: 1.47, z: 0.55, scale: 0.4, duration: t.pull, ease: 'power2.out' }, 'pull')
    .to(a.right, { prop: 1, duration: t.pull * 0.4, ease: 'power2.out' }, 'pull')
    .to(a, { lookDrawer: 0, lookProp: 1, duration: t.pull * 0.9, ease: 'power2.inOut' }, 'pull')
    .addLabel('shut', `pull+=${t.pull * 0.8}`)
    .to(a.drawers, { [name]: 0, duration: 0.2, ease: 'power3.in' }, 'shut')
    .to(a, { squash: -0.16, lean: 0, duration: 0.07, ease: 'power2.out' }, 'shut+=0.18')
    .to(a, { squash: 0, duration: 0.3, ease: 'power2.out' }, 'shut+=0.26')
    .to(a, { turn: 0, duration: t.lift, ease: 'power2.inOut' }, 'shut+=0.06')
    .to(a.right, { over: 0, duration: t.lift, ease: 'power2.inOut' }, 'shut')
    .addLabel('lift', 'shut+=0.12')
}

/** Brings it down to the chest and takes it in both hands. */
const liftWithBothHands: Act = (tl, a, t) => {
  tl.to(a.left, { prop: 1, duration: t.lift * 0.8, ease: 'power2.inOut' }, 'lift')
    .to(a.prop, { y: 1.04, z: 0.66, scale: 1, rx: -0.12, duration: t.lift, ease: 'back.out(1.5)' }, 'lift')
    .to(a, { lookProp: 0, duration: 0.3 }, `lift+=${t.lift * 0.8}`)
    .addLabel('ready', `lift+=${t.lift}`)
}

const ACTS: Record<ArtifactType, Act> = {
  /** A small screen, in both hands. */
  'video'(tl, a, t) {
    openDrawer('video')(tl, a, t)
    liftOut('video')(tl, a, t)
    liftWithBothHands(tl, a, t)
  },

  /** A folded sheet, which it opens in front of you. */
  'git-diff'(tl, a, t) {
    openDrawer('git-diff')(tl, a, t)
    liftOut('git-diff')(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a, { lookProp: 1, duration: 0.2 }, 'ready-=0.1')
      .to(a.prop, { open: 1, duration: 0.5, ease: 'back.out(1.3)' }, 'ready-=0.05')
      .to(a, { lookProp: 0, duration: 0.3 }, 'ready+=0.3')
      .addLabel('done', 'ready+=0.45')
  },

  /** Holds a photo up high in one hand, like a proud photographer. */
  'screenshot'(tl, a, t) {
    openDrawer('screenshot')(tl, a, t)
    liftOut('screenshot')(tl, a, t)
    tl.to(a.left, { prop: 1, duration: t.pull * 0.8, ease: 'power2.inOut' }, 'shut-=0.12')
      .to(a.right, { prop: 0, free: 0, duration: t.lift * 0.8, ease: 'power2.out' }, 'lift')
      .to(a.prop, { x: 0.78, y: 1.52, z: 0.5, scale: 1, duration: t.lift * 1.15, ease: 'back.out(1.4)' }, 'lift+=0.08')
      .to(a, { lift: 0.05, duration: t.lift * 0.45, ease: 'power2.out', yoyo: true, repeat: 1 }, 'lift+=0.1')
      .to(a.prop, { rz: 0.09, duration: 0.13, ease: 'sine.inOut', yoyo: true, repeat: 3 }, `lift+=${t.lift * 1.15}`)
      .to(a, { lookProp: 0, duration: 0.3 }, `lift+=${t.lift}`)
      .addLabel('ready', `lift+=${t.lift * 1.2 + 0.42}`)
  },

  /** A report card. The ticks land one after another before it is offered. */
  'test-results'(tl, a, t) {
    openDrawer('test-results')(tl, a, t)
    liftOut('test-results')(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a, { lookProp: 1, duration: 0.2 }, 'ready')
      .to(a.prop, { open: 1, duration: 0.75, ease: 'none' }, 'ready')
      .to(a.prop, { y: 1.2, rz: -0.04, duration: 0.34, ease: 'back.out(2.4)' }, 'ready+=0.72')
      .to(a, { lookProp: 0, squash: 0.1, duration: 0.24, ease: 'power2.out' }, 'ready+=0.72')
      .to(a, { squash: 0, duration: 0.3, ease: 'power2.in' }, 'ready+=0.98')
      .addLabel('done', 'ready+=1.08')
  },

  /** A marked-up page. It reads along as the remarks are ticked off, and nods. */
  'review'(tl, a, t) {
    openDrawer('review')(tl, a, t)
    liftOut('review')(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a, { lookProp: 1, duration: 0.2 }, 'ready')
      .to(a.prop, { open: 1, duration: 0.8, ease: 'none' }, 'ready')
      .to(a, { lookProp: 0, squash: -0.07, duration: 0.16, ease: 'power2.out' }, 'ready+=0.8')
      .to(a, { squash: 0, duration: 0.34, ease: 'back.out(2.2)' }, 'ready+=0.96')
      .addLabel('done', 'ready+=1.1')
  },

  /** Tosses a tiny window into the air and catches it at full size. */
  'live-preview'(tl, a, t) {
    openDrawer('live-preview')(tl, a, t)
    liftOut('live-preview')(tl, a, t)
    tl.addLabel('toss', 'lift+=0.2')
      .to(a.prop, { y: 1.26, z: 0.62, duration: 0.2, ease: 'power2.inOut' }, 'toss-=0.2')
      .to(a, { squash: -0.14, duration: 0.14, ease: 'power2.out' }, 'toss-=0.1')
      .to(a, { squash: 0.08, duration: 0.2, ease: 'power2.out' }, 'toss+=0.04')
      .set(a.right, { x: -0.32, y: 1.2, z: 0.6, grip: 0 }, 'toss')
      .set(a.left, { x: 0.32, y: 1.2, z: 0.6, grip: 0 }, 'toss')
      .to(a.right, { prop: 0, free: 1, duration: 0.16 }, 'toss+=0.04')
      .to(a.left, { free: 1, duration: 0.3, ease: 'power2.out' }, 'toss-=0.1')
      // Past its face, so it can watch it go up and come down.
      .to(a.prop, { y: 2.1, z: 0.7, duration: 0.42, ease: 'power2.out' }, 'toss')
      .to(a.prop, { y: 1.05, z: 0.66, duration: 0.4, ease: 'power2.in' }, 'toss+=0.42')
      .to(a.prop, { x: 0.52, duration: 0.41, ease: 'sine.out' }, 'toss')
      .to(a.prop, { x: 0, duration: 0.41, ease: 'sine.in' }, 'toss+=0.41')
      .to(a.prop, { ry: Math.PI * 2, scale: 1, duration: 0.82, ease: 'power1.inOut' }, 'toss')
      .to([a.left, a.right], { prop: 1, duration: 0.12 }, 'toss+=0.74')
      .to(a, { squash: -0.18, duration: 0.1, ease: 'power2.out' }, 'toss+=0.82')
      .to(a.prop, { y: 1.0, rx: -0.12, duration: 0.14, ease: 'power2.out' }, 'toss+=0.82')
      .to(a, { squash: 0, lookProp: 0, duration: 0.4, ease: 'back.out(2.5)' }, 'toss+=0.94')
      // A full turn looks the same as none, and the offer should not wind it back.
      .set(a.prop, { ry: 0 }, 'toss+=0.97')
      .addLabel('ready', 'toss+=1.15')
  },

  /** Unrolls a note from the top. */
  'activity'(tl, a, t) {
    openDrawer('activity')(tl, a, t)
    liftOut('activity')(tl, a, t)
    liftWithBothHands(tl, a, t)
    tl.to(a.prop, { y: 1.16, duration: 0.4, ease: 'power2.out' }, 'ready-=0.2')
      .to(a.prop, { open: 1, duration: 0.55, ease: 'bounce.out' }, 'ready')
      .addLabel('done', 'ready+=0.5')
  },

  /** The same small screen as a video. */
  'story'(tl, a, t) {
    ACTS.video(tl, a, t)
  },

  /** Unrolls the overview like a map. */
  'parts'(tl, a, t) {
    ACTS.activity(tl, a, t)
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
  'review': { rx: 0, ry: -24 },
  'live-preview': { rx: 0, ry: 24 },
  'activity': { rx: -58, ry: 0 },
  'story': { rx: 0, ry: 0 },
  'parts': { rx: -58, ry: 0 },
}

/** The full performance: the act for this kind of artifact, the offer, and the handover to HTML. */
export function buildPresentation(type: ArtifactType, context: PresentationContext): Timeline {
  const { engine, frame, timing: t, target } = context
  const { action } = engine
  takeOver(action)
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
      x: high ? 0.8 : 0.4,
      y: high ? 1.4 : 1.1,
      z: 0.62,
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

/** For what was in a drawer already: the drawer opens and the panel comes out of it, into both hands. */
export function buildReturn(type: ArtifactType, context: PresentationContext): Timeline {
  const { stage, engine, frame, timing: t, target } = context
  const { action } = engine
  const name = DRAWER_FOR[type]
  takeOver(action)
  action.drawer = name
  context.onOffer()
  const rect = target()
  Object.assign(frame, { w: rect.w, h: rect.h, scale: 0.04, rx: 0, ry: 0, rz: -7, opacity: 0, held: 0 })
  const way = { t: 0 }
  const follow = () => {
    // Mimo may still be on its way, so it starts from where the drawer is now.
    const inside = stage.lens!.project(engine.drawerPosition(type))
    const to = target()
    frame.x = inside.x - frame.w / 2 + (to.x + frame.w / 2 - inside.x) * way.t
    frame.y = inside.y - frame.h / 2 + (to.y + frame.h / 2 - inside.y) * way.t
  }
  return gsap.timeline()
    .to(action.drawers, { [name]: 1, duration: 0.24, ease: 'back.out(1.7)' }, 0)
    .to(action, { lookDrawer: 0.8, duration: 0.2, ease: 'power2.out' }, 0)
    .to(frame, { opacity: 1, duration: 0.1, ease: 'none' }, 0.16)
    .to(way, { t: 1, duration: t.back, ease: 'power2.inOut', onUpdate: follow }, 0.16)
    .to(frame, { scale: 1, duration: t.back, ease: 'power2.inOut' }, 0.16)
    .to(frame, { rz: 0, duration: t.back, ease: 'back.out(1.6)' }, 0.2)
    .to(action, { lookDrawer: 0, duration: 0.3, ease: 'power2.inOut' }, 0.34)
    .to(action.drawers, { [name]: 0, duration: 0.2, ease: 'power3.in' }, 0.5)
    .to(action, { squash: -0.14, duration: 0.07, ease: 'power2.out' }, 0.68)
    .to(action, { squash: 0, duration: 0.3, ease: 'power2.out' }, 0.75)
    .call(context.onHandoff, undefined, 0.4)
    .to([action.left, action.right], { panel: 1, duration: 0.34, ease: 'power2.out' }, 0.42)
}

/** No performance: the panel arrives in place and the mascot simply holds it. */
export function buildReducedPresentation(context: PresentationContext): Timeline {
  const { engine, frame, timing: t, target } = context
  const { action } = engine
  takeOver(action)
  context.onOffer()
  const rect = target()
  Object.assign(frame, { ...rect, scale: 0.985, rx: 0, ry: 0, rz: 0, opacity: 0, held: 0 })
  return gsap.timeline()
    .call(context.onHandoff, undefined, 0.01)
    .to(frame, { opacity: 1, scale: 1, duration: t.reduced, ease: 'power1.out' }, 0.02)
    .to([action.left, action.right], { panel: 1, duration: t.reduced }, 0.02)
}

/** The drawer slides open, the panel shrinks into it, and it falls shut. */
export function buildDismissal(stage: Stage, frame: PanelFrame, type: ArtifactType, timing: PresentationTiming, reduced: boolean): Timeline {
  const tl = gsap.timeline()
  const { engine, lens } = stage
  if (!engine || !lens || reduced) {
    return tl.to(frame, { opacity: 0, scale: 0.985, held: 0, duration: 0.12, ease: 'power1.in' })
  }
  const { action } = engine
  const name = DRAWER_FOR[type]
  const start = { x: frame.x, y: frame.y }
  const way = { t: 0 }
  tl.to(action.drawers, { [name]: 1, duration: 0.26, ease: 'back.out(1.6)' }, 0)
    .to(way, {
      t: 1,
      duration: timing.dismiss,
      ease: 'power3.in',
      onUpdate() {
        // Mimo may be on the move, so aim at where the drawer is now.
        const inside = lens.project(engine.drawerPosition(type))
        frame.x = start.x + (inside.x - frame.w / 2 - start.x) * way.t
        frame.y = start.y + (inside.y - frame.h / 2 - start.y) * way.t
      },
    }, 0.04)
    .to(frame, { scale: 0.04, held: 0, rz: 5, duration: timing.dismiss, ease: 'power3.in' }, 0.04)
    .to(frame, { opacity: 0, duration: 0.12, ease: 'none' }, timing.dismiss - 0.07)
    .to(action.drawers, { [name]: 0, duration: 0.2, ease: 'power3.in' }, timing.dismiss + 0.08)
    .to(action, { squash: -0.14, duration: 0.07, ease: 'power2.out' }, timing.dismiss + 0.26)
    .to(action, { squash: 0, duration: 0.3, ease: 'power2.out' }, timing.dismiss + 0.34)
  // With something else in hand it only glances, and the drawer minds itself.
  if (action.lookDrawer === 0 && action.offer === 1) {
    tl.call(() => { action.drawer = name }, undefined, 0)
      .to(action, { lookDrawer: 0.7, turn: ANGLE * 0.7, duration: 0.3 }, 0.04)
      .to(action, { lookDrawer: 0, turn: 0, duration: 0.4 }, timing.dismiss + 0.3)
  }
  return tl
}
