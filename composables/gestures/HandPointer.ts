import type { Acts, Place } from './HandControl.ts'

/** What two hands do to whatever is between them. Sent as a `stretch` event, so a panel can decide what it means. */
export interface Stretch extends Place { factor: number; total: number }

const CLICKABLE = 'button:not(:disabled), a[href], input, textarea, select, [data-aim]'
const WRITABLE = 'input, textarea, select'
/** A hand is less exact than a mouse, so just beside a button counts too. In CSS pixels. */
const NEAR = 15
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [-0.7, -0.7]].map(([x, y]) => [x! * NEAR, y! * NEAR] as const)
/**
 * How far a pinching hand can move and still mean a click, as a share of the screen. Hands are
 * never still, and one centimetre is already about 0.02. A button that stands still has nothing
 * else to do with a movement. In what scrolls it is a trade, and a title should follow at once.
 */
const SLACK = { button: 0.08, scrolls: 0.025, grab: 0.0125 }
/** Scrolling goes further than the hand does, or a long file takes forever. */
const SCROLL = 1.8

/**
 * The hand as a pointer on the page. It sends the same events as a mouse, so
 * everything you can click works without knowing about hands. Elements with
 * `data-grab` get the whole movement, and one with `data-aim` stands for the
 * button inside it. What is in an iframe is out of reach.
 */
export class HandPointer implements Omit<Acts, 'means' | 'sign'> {
  /** Everything the finger is over, from the inside out. */
  private over: Element[] = []
  /** What a pinch would click. */
  private target: Element | null = null
  private down: { at: Place; last: Place | null; on: Element | null; target: Element | null; grab: Element | null } | null = null
  /** What two hands are pulling at, and the point that stays where it is. */
  private pulled: { on: Element; around: Place } | null = null
  private at: Place = { x: 0, y: 0 }

  hover(at: Place) {
    this.at = at
    const on = document.elementFromPoint(at.x, at.y)
    this.enter(on)
    this.aim(this.clickableAt(at, on))
    if (on) this.fire(on, 'pointermove')
  }

  leave() {
    this.enter(null)
    this.aim(null)
  }

  press(at: Place) {
    const on = this.over[0] ?? null
    this.down = { at, last: null, on, target: this.target, grab: this.target ? null : on?.closest('[data-grab]') ?? null }
    if (this.down.grab) this.fire(this.down.grab, 'pointerdown')
    if (isSlider(this.target)) {
      slide(this.target, at.x)
      return 0
    }
    return this.down.grab ? SLACK.grab : this.target && !scrollable(on) ? SLACK.button : SLACK.scrolls
  }

  drag(at: Place) {
    if (!this.down) return
    this.at = at
    const { last, grab, target, on } = this.down
    this.down.last = at
    if (isSlider(target)) return slide(target, at.x)
    this.aim(null)
    if (grab) this.fire(grab, 'pointermove')
    else if (last) scrollable(on)?.scrollBy((last.x - at.x) * SCROLL, (last.y - at.y) * SCROLL)
  }

  release(clean: boolean) {
    const { down } = this
    this.down = null
    if (!down) return
    if (down.grab) this.fire(down.grab, clean ? 'pointerup' : 'pointercancel')
    else if (clean && !down.last && !isSlider(down.target)) this.click(down.target ?? down.on, down.at)
  }

  stretch(factor: number, total: number, at: Place) {
    this.aim(null)
    // It stays with what it began on, also when that moves away underneath.
    if (!this.pulled?.on.isConnected) this.pulled = this.stretchable(at)
    if (!this.pulled) return
    const { on, around } = this.pulled
    on.dispatchEvent(new CustomEvent<Stretch>('stretch', { bubbles: true, cancelable: true, detail: { ...around, factor, total } }))
  }

  settle() {
    this.pulled = null
  }

  /** What you pointed at, or else what is between your hands, or else the newest panel. Hands meet in the middle, and panels often stand beside it. */
  private stretchable(between: Place) {
    const inside = (around: Place) => {
      const on = document.elementFromPoint(around.x, around.y)
      return on?.closest('[data-stretch]') ? { on, around } : null
    }
    const newest = [...document.querySelectorAll('[data-stretch]')].at(-1)?.getBoundingClientRect()
    return (this.over.length ? inside(this.at) : null) ?? inside(between) ?? (newest ? inside({ x: newest.x + newest.width / 2, y: newest.y + newest.height / 2 }) : null)
  }

  private click(target: Element | null, at: Place) {
    if (!target?.isConnected) return
    this.at = at
    const button = target.matches('[data-aim]') ? target.querySelector('button') ?? target : target
    this.fire(button, 'pointerdown')
    this.fire(button, 'pointerup')
    if (button.matches(WRITABLE)) (button as HTMLElement).focus()
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: at.x, clientY: at.y }))
  }

  private clickableAt({ x, y }: Place, on: Element | null) {
    const exact = on?.closest(CLICKABLE)
    if (exact) return exact
    for (const [dx, dy] of AROUND) {
      const near = document.elementFromPoint(x + dx, y + dy)?.closest(CLICKABLE)
      if (near) return near
    }
    return null
  }

  /** Lights up what you are pointing at. The stylesheet does the rest. */
  private aim(target: Element | null) {
    if (target === this.target) return
    this.target?.removeAttribute('data-aimed')
    target?.setAttribute('data-aimed', '')
    this.target = target
  }

  /** Panels hold still while something is over them, so they have to know. */
  private enter(on: Element | null) {
    if (on === (this.over[0] ?? null)) return
    const now: Element[] = []
    for (let element = on; element; element = element.parentElement) now.push(element)
    const { over } = this
    this.over = now
    for (const element of over) if (!now.includes(element)) this.fire(element, 'pointerleave')
    for (const element of now.toReversed()) if (!over.includes(element)) this.fire(element, 'pointerenter')
  }

  private fire(on: Element, type: string) {
    const travels = type !== 'pointerenter' && type !== 'pointerleave'
    on.dispatchEvent(new PointerEvent(type, {
      bubbles: travels, cancelable: travels, composed: travels, view: window,
      pointerId: 1000, pointerType: 'hand', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: this.down ? 1 : 0,
      clientX: this.at.x, clientY: this.at.y,
    }))
  }
}

function scrollable(from: Element | null) {
  for (let element = from; element; element = element.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(element)
    const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll'
    if ((scrolls(overflowY) && element.scrollHeight > element.clientHeight) || (scrolls(overflowX) && element.scrollWidth > element.clientWidth)) return element
  }
  return null
}

const isSlider = (element: Element | null): element is HTMLInputElement => element instanceof HTMLInputElement && element.type === 'range'

function slide(slider: HTMLInputElement, x: number) {
  const { left, width } = slider.getBoundingClientRect()
  const [min, max] = [Number(slider.min || 0), Number(slider.max || 100)]
  slider.value = String(min + Math.min(1, Math.max(0, (x - left) / width)) * (max - min))
  slider.dispatchEvent(new Event('input', { bubbles: true }))
}
