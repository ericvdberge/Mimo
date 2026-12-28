import { levels } from '~/composables/companion/levels'
import type { MascotEngine } from '~/composables/mascot/MascotEngine'

export interface Point3 { x: number; y: number; z: number }

/** Converts between the scene and the page. Supplied by the canvas once it is running. */
export interface Lens {
  /** World point to CSS pixels. */
  project: (point: Point3) => { x: number; y: number }
  /** CSS pixels to the world point on the plane at depth z. */
  unproject: (x: number, y: number, z: number, out: Point3) => void
  /** How many CSS pixels one world unit covers at z = 0. */
  pixelsPerUnit: () => number
}

/**
 * Where a panel is right now, in CSS pixels. GSAP tweens these numbers and the
 * stage writes them to the DOM, so the canvas and the HTML move on the same frame.
 */
export interface PanelFrame {
  x: number
  y: number
  w: number
  h: number
  scale: number
  rx: number
  ry: number
  rz: number
  opacity: number
  /** 0..1, how much the panel rides along with the mascot's hands. */
  held: number
}

export const createFrame = (): PanelFrame => ({
  x: 0, y: 0, w: 480, h: 360, scale: 1, rx: 0, ry: 0, rz: 0, opacity: 0, held: 0,
})

/** Rises with a sound at once and lets it die away more slowly. */
const follow = (from: number, to: number, delta: number) => from + (to - from) * Math.min(1, delta * (to > from ? 26 : 9))

interface PanelEntry {
  frame: PanelFrame
  /** Set while someone is reading or using the panel. */
  steady: boolean
  /** Eases toward 1 when steadied, which cancels the ride. */
  calm: number
  element: HTMLElement | null
  size: string
  transform: string
  opacity: string
}

/**
 * The seam between Three.js and Vue. It owns no reactive state on purpose:
 * everything here changes every frame.
 */
export class Stage {
  lens: Lens | null = null
  engine: MascotEngine | null = null
  width = 1
  height = 1
  /** `right`: the panel sits beside the mascot. `below`: it is held by its top edge. */
  arrangement: 'right' | 'below' = 'right'
  heldId: string | null = null
  /** The panel to look or point at when none is held. */
  focusId: string | null = null
  /** How loud you are, 0 to 1, smoothed for showing. */
  heard = 0
  /** Called once per frame after everything has moved. */
  readonly listeners = new Set<() => void>()

  private readonly panels = new Map<string, PanelEntry>()
  private readonly cursor = { x: 0, y: 0, seen: false }

  frame(id: string) {
    let entry = this.panels.get(id)
    if (!entry) {
      entry = { frame: createFrame(), steady: false, calm: 0, element: null, size: '', transform: '', opacity: '' }
      this.panels.set(id, entry)
    }
    return entry.frame
  }

  attach(id: string, element: HTMLElement) {
    this.frame(id)
    this.panels.get(id)!.element = element
  }

  /** Holds a panel still while the pointer or focus is on it, so nobody has to read a moving target. */
  steady(id: string, on: boolean) {
    const entry = this.panels.get(id)
    if (entry) entry.steady = on
  }

  detach(id: string) {
    this.panels.delete(id)
    if (this.heldId === id) this.heldId = null
    if (this.focusId === id) this.focusId = null
  }

  get pixelsPerUnit() {
    return this.lens?.pixelsPerUnit() ?? this.height / 3.5
  }

  movePointer(x: number, y: number) {
    this.cursor.x = x
    this.cursor.y = y
    this.cursor.seen = true
  }

  leavePointer() {
    this.cursor.seen = false
  }

  /** The mascot's head in CSS pixels, with a radius for hit testing. */
  head() {
    if (!this.engine || !this.lens) return null
    const at = this.lens.project(this.engine.headPosition())
    return { ...at, radius: 0.48 * this.pixelsPerUnit * this.engine.rig.root.scale.x }
  }

  tick(delta: number) {
    const { engine } = this
    this.heard = follow(this.heard, levels.heard(), delta)
    for (const entry of this.panels.values()) {
      entry.calm += ((entry.steady ? 1 : 0) - entry.calm) * Math.min(1, delta * 7)
      if (Math.abs(entry.calm - (entry.steady ? 1 : 0)) < 0.002) entry.calm = entry.steady ? 1 : 0
    }
    if (engine) {
      engine.heard = this.heard
      engine.spoken = follow(engine.spoken, levels.spoken(), delta)
      this.updatePointer(engine, delta)
      this.updatePanelTarget(engine)
      engine.update(delta)
    }
    this.writePanels()
    for (const listener of this.listeners) listener()
  }

  private updatePointer(engine: MascotEngine, delta: number) {
    const { pointer } = engine
    pointer.active += ((this.cursor.seen ? 1 : 0) - pointer.active) * Math.min(1, delta * 3)
    const head = this.head()
    if (!head || !this.cursor.seen) return
    const soften = (v: number) => v / (0.6 + Math.abs(v))
    pointer.x = soften((this.cursor.x - head.x) / (this.width * 0.4))
    pointer.y = soften(-(this.cursor.y - head.y) / (this.height * 0.45))
  }

  /** Tells the engine where the edge of the panel is, so the hands can close on it. */
  private updatePanelTarget(engine: MascotEngine) {
    const id = this.heldId ?? this.focusId
    const entry = id ? this.panels.get(id) : undefined
    const { lens } = this
    engine.panel.active = !!entry && !!lens
    if (!entry || !lens) return
    const { x, y, w, h, scale } = entry.frame
    const { dx, dy } = this.ride(entry)
    const cx = x + w / 2 + dx
    const cy = y + h / 2 + dy
    const halfW = (w / 2) * scale
    const halfH = (h / 2) * scale
    const reach = 0.42 * engine.rig.root.scale.x
    const unit = this.pixelsPerUnit * engine.rig.root.scale.x
    if (this.arrangement === 'below') {
      // The panel is in front here, so the hands rest just above its edge.
      const spread = Math.min(halfW * 0.8, unit * 0.42)
      const root = lens.project(engine.rig.root.position)
      lens.unproject(root.x + spread, cy - halfH - unit * 0.03, reach, engine.panel.near)
      lens.unproject(root.x - spread, cy - halfH - unit * 0.03, reach, engine.panel.far)
    } else {
      const edge = cx - halfW
      const top = lens.project(engine.shoulderPosition()).y
      const grip = Math.min(cy + halfH * 0.86, Math.max(cy - halfH * 0.86, top + unit * 0.04))
      lens.unproject(edge - 8, grip, reach, engine.panel.near)
      lens.unproject(edge - 8, Math.min(cy + halfH * 0.94, grip + unit * 0.3), reach + 0.06, engine.panel.far)
    }
    lens.unproject(cx, cy, 0.3, engine.panel.focus)
  }

  /** The held panel floats with the body, so it reads as carried rather than pinned. */
  private ride({ frame, calm }: PanelEntry) {
    if (!this.engine || frame.held <= 0) return { dx: 0, dy: 0, dr: 0 }
    const amount = frame.held * (1 - calm) * this.engine.weightOf('PRESENTING')
    return {
      dx: 0,
      dy: -this.engine.hover * this.pixelsPerUnit * 0.8 * amount,
      dr: -this.engine.sway * 7 * amount,
    }
  }

  private writePanels() {
    for (const entry of this.panels.values()) {
      const { element, frame } = entry
      if (!element) continue
      const { dx, dy, dr } = this.ride(entry)
      const tilt = frame.rx || frame.ry ? `perspective(1400px) rotateX(${frame.rx.toFixed(2)}deg) rotateY(${frame.ry.toFixed(2)}deg) ` : ''
      const transform = `translate3d(${(frame.x + dx).toFixed(2)}px,${(frame.y + dy).toFixed(2)}px,0) ${tilt}rotate(${(frame.rz + dr).toFixed(3)}deg) scale(${frame.scale.toFixed(4)})`
      if (transform !== entry.transform) element.style.transform = entry.transform = transform
      const size = `${Math.round(frame.w)}|${Math.round(frame.h)}`
      if (size !== entry.size) {
        entry.size = size
        element.style.width = `${Math.round(frame.w)}px`
        element.style.height = `${Math.round(frame.h)}px`
      }
      const opacity = frame.opacity.toFixed(3)
      if (opacity !== entry.opacity) {
        element.style.opacity = entry.opacity = opacity
        element.style.visibility = frame.opacity < 0.004 ? 'hidden' : 'visible'
      }
    }
  }
}
