import type { ArtifactType, PanelDock } from '#shared/artifact'

export interface Rect { x: number; y: number; w: number; h: number }

export interface LayoutPanel {
  id: string
  type: ArtifactType
  dock: PanelDock
  expanded: boolean
}

export interface LayoutInput {
  width: number
  height: number
  /** CSS pixels per world unit at the mascot's depth. */
  unit: number
  panels: LayoutPanel[]
}

export interface StageLayout {
  arrangement: 'right' | 'below'
  mascot: { x: number; ground: number; scale: number }
  /** Bottom centre of the caption that floats above the mascot. */
  caption: { x: number; y: number; width: number }
  panels: Record<string, Rect>
  /** Docked panels with no room while another one is expanded. */
  hidden: string[]
}

const HEADER = 76
const FOOTER = 132
const MARGIN = 28
const GAP = 22

/** World-unit measurements of the character, used to reserve space for it. */
const MASCOT_HEIGHT = 2.18
const MASCOT_HALF = 0.8
/** Distance from the mascot's centre to the edge of the panel it holds. */
const REACH = 0.86
/** On a narrow screen the panel hides everything below this height. */
const BEHIND = 0.92

const PREFERRED: Record<ArtifactType, { w: number; h: number }> = {
  'video': { w: 620, h: 436 },
  'git-diff': { w: 640, h: 480 },
  'screenshot': { w: 600, h: 440 },
  'test-results': { w: 460, h: 480 },
  'review': { w: 540, h: 500 },
  'live-preview': { w: 620, h: 500 },
  'activity': { w: 400, h: 384 },
  'story': { w: 620, h: 440 },
  'parts': { w: 600, h: 446 },
}

/** Lists stop growing once they are comfortable to read. Everything else takes the room there is. */
const LARGEST: Partial<Record<ArtifactType, { w: number; h: number }>> = {
  'test-results': { w: 780, h: 720 },
  'review': { w: 820, h: 760 },
  'activity': { w: 600, h: 480 },
  'story': { w: 980, h: 640 },
  'parts': { w: 860, h: 640 },
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

/** Pictures are 16:10 inside a small frame, so their panels keep that shape at any size. */
const isPicture = (type: ArtifactType) => type === 'video' || type === 'screenshot'
const pictureHeight = (w: number) => (w - 16) * 0.625 + 60
const pictureWidth = (h: number) => (h - 60) / 0.625 + 16

export function preferredSize(type: ArtifactType) {
  return PREFERRED[type]
}

/**
 * Places the mascot and its docked panels as one composition. Pure: the same
 * input always gives the same stage, which keeps resizes and re-entries calm.
 */
export function layoutStage({ width: W, height: H, unit, panels }: LayoutInput): StageLayout {
  const docked = panels.filter(p => p.dock !== 'free')
  const right = docked.find(p => p.dock === 'right')
  const left = docked.find(p => p.dock === 'left')
  return W < 860 || W / H < 1.02
    ? layoutBelow(W, H, unit, right ?? left, docked)
    : layoutBeside(W, H, unit, right, left)
}

function layoutBeside(W: number, H: number, unit: number, right?: LayoutPanel, left?: LayoutPanel): StageLayout {
  const expanded = [right, left].find(p => p?.expanded)
  const captionSpace = 112
  const room = H - HEADER - FOOTER - captionSpace
  const fit = clamp(room / (MASCOT_HEIGHT * unit), 0.45, 1.12)
  const regionTop = HEADER + 4
  const regionHeight = H - FOOTER - regionTop - 8
  const ground = H - FOOTER - 22
  const rects: Record<string, Rect> = {}
  const hidden: string[] = []

  if (expanded) {
    const scale = Math.min(fit, 0.78, (W * 0.17) / (MASCOT_HALF * unit))
    const half = MASCOT_HALF * unit * scale
    const reach = REACH * unit * scale
    const most = LARGEST[expanded.type]
    const picture = isPicture(expanded.type)
    const w = Math.min(W - MARGIN * 2 - half - reach, most?.w ?? (picture ? pictureWidth(regionHeight) : Infinity))
    const h = Math.min(regionHeight, most?.h ?? (picture ? pictureHeight(w) : Infinity))
    const x = (W - half - reach - w) / 2 + half
    rects[expanded.id] = { x: x + reach, y: regionTop + (regionHeight - h) * 0.6, w, h }
    for (const p of [right, left]) if (p && p !== expanded) hidden.push(p.id)
    return finish('right', W, unit, { x, ground, scale }, rects, hidden, half * 2 + 12)
  }

  let scale = right || left ? Math.min(fit, 1) : fit
  let rw = right ? PREFERRED[right.type].w : 0
  let lw = left ? PREFERRED[left.type].w * 0.86 : 0
  const available = W - MARGIN * 2
  const body = () => {
    const half = MASCOT_HALF * unit * scale
    return (left ? half + GAP : half) + (right ? REACH * unit * scale : half)
  }
  if (rw + lw + body() > available) {
    // Shrink the panels first, then the mascot, then accept the minimum.
    const shrink = clamp((available - body()) / (rw + lw), 0.62, 1)
    rw *= shrink
    lw *= shrink
    if (rw + lw + body() > available) {
      const side = (left ? GAP : 0)
      scale = clamp((scale * (available - rw - lw - side)) / (body() - side), 0.5, scale)
    }
  }

  const half = MASCOT_HALF * unit * scale
  const total = rw + lw + body()
  const start = (W - total) / 2
  const x = left ? start + lw + GAP + half : start + half
  const middle = regionTop + regionHeight * 0.53
  const place = (panel: LayoutPanel, px: number, w: number) => {
    const ratio = w / PREFERRED[panel.type].w
    const wanted = isPicture(panel.type) ? pictureHeight(w) : Math.max(300, PREFERRED[panel.type].h * Math.max(ratio, 0.84))
    const h = Math.min(regionHeight, wanted)
    rects[panel.id] = { x: px, y: clamp(middle - h / 2, regionTop, regionTop + regionHeight - h), w, h }
  }
  if (right) place(right, x + REACH * unit * scale, rw)
  if (left) place(left, x - half - GAP - lw, lw)
  return finish('right', W, unit, { x, ground, scale }, rects, hidden, right || left ? half * 2 + 40 : 760)
}

/** Narrow or portrait: the mascot stands behind the panel and holds it by the top edge. */
function layoutBelow(W: number, H: number, unit: number, panel: LayoutPanel | undefined, docked: LayoutPanel[]): StageLayout {
  const rects: Record<string, Rect> = {}
  const hidden = docked.filter(p => p !== panel).map(p => p.id)
  const byWidth = (W * 0.42) / (MASCOT_HALF * unit)
  if (!panel) {
    const scale = clamp(Math.min(byWidth, (H - HEADER - FOOTER - 130) / (MASCOT_HEIGHT * unit)), 0.35, 1.05)
    return finish('below', W, unit, { x: W / 2, ground: H - FOOTER - 34, scale }, rects, hidden, W - 40)
  }
  const captionSpace = panel.expanded ? 40 : 84
  const share = panel.expanded ? 0.24 : 0.36
  const visible = (H - HEADER - FOOTER - captionSpace) * share
  // Only the part above its hands needs to clear the panel.
  const scale = clamp(Math.min(byWidth, visible / ((MASCOT_HEIGHT - BEHIND) * unit)), 0.3, 0.9)
  const top = HEADER + captionSpace + (MASCOT_HEIGHT - BEHIND) * unit * scale
  const w = Math.min(W - 24, 720)
  const wanted = isPicture(panel.type) ? pictureHeight(w) : panel.expanded ? H : PREFERRED[panel.type].h
  const h = Math.min(H - FOOTER - top, wanted)
  rects[panel.id] = { x: (W - w) / 2, y: top, w, h }
  return finish('below', W, unit, { x: W / 2, ground: top + BEHIND * unit * scale, scale }, rects, hidden, W - 40)
}

function finish(
  arrangement: StageLayout['arrangement'],
  W: number,
  unit: number,
  mascot: StageLayout['mascot'],
  panels: Record<string, Rect>,
  hidden: string[],
  captionWidth: number,
): StageLayout {
  const headTop = mascot.ground - MASCOT_HEIGHT * unit * mascot.scale
  const width = Math.min(captionWidth, W - 32)
  // Whole pixels, so text is sharp once a panel has come to rest.
  for (const rect of Object.values(panels)) {
    rect.x = Math.round(rect.x)
    rect.y = Math.round(rect.y)
    rect.w = Math.round(rect.w)
    rect.h = Math.round(rect.h)
  }
  return {
    arrangement,
    mascot,
    caption: {
      x: clamp(mascot.x, width / 2 + 12, W - width / 2 - 12),
      y: headTop - 30,
      width,
    },
    panels,
    hidden,
  }
}
