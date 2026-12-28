import type { Pose, Reading } from './reading.ts'

export interface Place { x: number; y: number }

/** What hands can do. `HandPointer` does it to the page. */
export interface Acts {
  /** The finger that points is here now. */
  hover: (at: Place) => void
  /** Nobody points any more. */
  leave: () => void
  /** Thumb and finger came together. */
  press: (at: Place) => void
  /** They move while they are together. Not called for the trembling of a hand that only clicks. */
  drag: (at: Place) => void
  /** They let go. `clean` is false when it was cut short, so nothing should come of it. */
  release: (clean: boolean) => void
  /** Two pinching hands move apart, or together. `factor` is since the last call, `total` since they began. */
  stretch: (factor: number, total: number, at: Place) => void
  /** One of them let go. */
  settle: () => void
  /** Whether holding up a thumb or a palm would do something right now. */
  means: (pose: Sign) => boolean
  sign: (pose: Sign) => void
}

export type Sign = Extract<Pose, 'thumb' | 'palm'>
/** What your hands are doing, for showing. */
export type Doing = 'point' | 'pinch' | 'move' | 'stretch' | Sign | null

/** A hand that is followed from one picture to the next. */
export interface Track extends Place {
  /** Where the camera last saw it. The hand on screen glides there. */
  to: Place
  pose: Pose
  /** When it took on this pose or began to pinch, and where. */
  since: number
  from: Place
  /** When the camera last saw it, and last saw it in this pose. */
  seen: number
  sure: number
  /** True once it has pointed. A hand that never did is just a hand, and does nothing. */
  live: boolean
  pinched: boolean
  /** Thumb and finger touch, whether or not that means anything yet, and since when. */
  touches: boolean
  met: number
  /** 0 when open to 1 when thumb and finger touch. */
  grip: number
  /** Did its job, and has to let go before it can start on something else. */
  spent: boolean
  /** 0 to 1, how long a thumb or palm has been held up. */
  held: number
}

/** Thumb and finger touch below the first, and have let go above the second. */
const TOUCH = 0.38
const APART = 0.46
/** Milliseconds a hand can be missing from the pictures before it is gone, without pictures at all, and a pose before it is over. */
const PATIENCE = 300
const BLIND = 1000
const DOUBT = 100
/** The same, for a hand that holds a sign while the model has no idea what it sees. That is not the same as seeing something else. */
const UNSURE = 300
/** Milliseconds before a held sign starts to count, and how long it then takes. */
const LEAD = 250
const HOLD = 750
/** Two hands cannot be this close, as a share of the screen. It is one hand that the model sees twice. */
const SAME = 0.08
/** How far a hand can wander while it holds a sign, as a share of the screen. */
const STILL = 0.09
/** CSS pixels a pinching hand can move and still mean a click. */
const SLACK = 24

const between = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Turns what the camera sees into pointing, pinching, stretching and signs.
 * `see` is called for every picture, `tick` for every frame on screen, which
 * is more often. Pure apart from `Acts`: it knows nothing of the page.
 */
export class HandControl {
  tracks: Track[] = []
  doing: Doing = null
  private readonly acts: Acts
  private width = 1
  private height = 1
  /** The hand that points. */
  private lead: Track | null = null
  /** When the last picture came in. */
  private looked = 0
  private pressing = false
  private moved = false
  private began: Place = { x: 0, y: 0 }
  /** How far apart two pinching hands are, and were at the start. */
  private span: { now: number; first: number } | null = null

  constructor(acts: Acts) {
    this.acts = acts
  }

  resize(width: number, height: number) {
    this.width = width
    this.height = height
  }

  see(hands: Reading[], now: number) {
    this.looked = now
    const free = [...this.tracks]
    const taken: Place[] = []
    for (const hand of hands) {
      const to = { x: hand.x * this.width, y: hand.y * this.height }
      if (taken.some(place => between(place, to) < this.width * SAME)) continue
      taken.push(to)
      // The one that already points has the first claim, or its double could take over and do nothing.
      const away = (track: Track) => between(track.to, to) - (track.live ? this.width * SAME : 0)
      const near = free.toSorted((a, b) => away(a) - away(b))[0]
      let track = near && between(near.to, to) < this.width * 0.35 ? near : undefined
      if (track) free.splice(free.indexOf(track), 1)
      else {
        track = { ...to, to, pose: 'other', since: now, from: to, seen: now, sure: now, live: false, pinched: false, touches: false, met: now, grip: 0, spent: false, held: 0 }
        this.tracks.push(track)
      }
      this.follow(track, hand, to, now)
    }
    // What is not in the picture does not touch.
    for (const track of free) track.touches = false
    this.join(now)
  }

  private follow(track: Track, hand: Reading, to: Place, now: number) {
    track.to = to
    track.seen = now
    track.grip = Math.min(1, Math.max(0, (0.75 - hand.gap) / (0.75 - TOUCH)))
    const touches = hand.gap < TOUCH && !hand.curled && hand.pose !== 'thumb'
    if (touches && !track.touches) track.met = now
    track.touches = touches
    // A pinch looks like all kinds of things to the model, so while it lasts only the fingers count.
    if (track.pinched) {
      if (hand.gap > APART || hand.curled) track.pinched = track.spent = false
      return
    }
    if (hand.pose === track.pose) track.sure = now
    // The model hesitates now and then. One picture that says otherwise means nothing.
    else if (now - track.sure > (track.held && hand.pose === 'other' ? UNSURE : DOUBT)) Object.assign(track, { pose: hand.pose, sure: now, since: now, from: to, held: 0, spent: false })
    if (hand.pose === 'steer' && now - track.since > 120) track.live = true
  }

  /** Decides which touches are a pinch. */
  private join(now: number) {
    const touching = this.tracks.filter(track => track.touches)
    // A hand that comes into view can look like anything for a picture or two.
    const sure = touching.filter(track => track.live || now - track.met > DOUBT)
    // Once one hand points, the other may join in without pointing first.
    if (this.tracks.some(track => track.live)) for (const track of sure) this.pinch(track).live = true
    // Nobody does this with both hands by accident. They can stretch, but not click.
    else if (sure.length === 2) for (const track of sure) this.pinch(track)
  }

  private pinch(track: Track) {
    // Fingers that close can pull the hand along. It is about what you saw when you began.
    if (!track.pinched) Object.assign(track, { pinched: true, from: { x: track.x, y: track.y } })
    return track
  }

  tick(delta: number, now: number) {
    for (const track of this.tracks) {
      // Follows a real movement at once, and irons out the trembling of a hand that aims.
      const distance = between(track, track.to)
      const steady = track.grip > 0.6 && !track.pinched ? 0.4 : 1
      const step = Math.min(1, delta * (4 + distance * 0.4) * steady)
      track.x += (track.to.x - track.x) * step
      track.y += (track.to.y - track.y) * step
    }
    // On a slow machine the next picture can be late. That does not mean the hand is not there.
    this.tracks = this.tracks.filter(({ seen }) => this.looked - seen <= PATIENCE && now - seen <= BLIND)

    const pinching = this.tracks.filter(track => track.pinched)
    if (pinching.length === 2) this.pull(pinching[0]!, pinching[1]!)
    else {
      if (this.span) this.acts.settle()
      this.span = null
      this.point(pinching.find(track => track.live && !track.spent))
      this.watchSigns(now)
    }
    this.doing = this.span ? 'stretch'
      : this.pressing ? (this.moved ? 'move' : 'pinch')
        : this.signing()?.pose as Sign | undefined ?? (this.lead ? 'point' : null)
  }

  private pull(a: Track, b: Track) {
    if (this.pressing) this.letGo(false)
    const now = Math.max(60, between(a, b))
    a.spent = b.spent = true
    this.span ??= { now, first: now }
    if (now !== this.span.now) this.acts.stretch(now / this.span.now, now / this.span.first, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    this.span.now = now
  }

  private point(pinching: Track | undefined) {
    const steers = (track: Track) => track.live && track.pose !== 'thumb' && !track.spent
    if (this.pressing) {
      // Out of sight is not the same as letting go.
      if (!this.tracks.includes(this.lead!)) this.letGo(false)
      else if (!this.lead!.pinched) this.letGo(true)
      else {
        this.moved ||= between(this.lead!, this.began) > SLACK
        if (this.moved) this.acts.drag({ x: this.lead!.x, y: this.lead!.y })
        return
      }
    }
    const was = this.lead
    this.lead = pinching ?? (was && this.tracks.includes(was) && steers(was) ? was : this.tracks.find(steers)) ?? null
    if (!this.lead) {
      if (was) this.acts.leave()
      return
    }
    const at = pinching ? pinching.from : { x: this.lead.x, y: this.lead.y }
    this.acts.hover(at)
    if (!pinching) return
    this.pressing = true
    this.moved = false
    this.began = at
    this.acts.press(at)
  }

  private letGo(clean: boolean) {
    this.pressing = false
    this.acts.release(clean)
  }

  private signing = () => this.tracks.find(track => track.held > 0)

  private watchSigns(now: number) {
    for (const track of this.tracks) {
      const { pose } = track
      track.held = 0
      if (this.pressing || track.spent || (pose !== 'thumb' && pose !== 'palm')) continue
      // A hand that was pointing often ends up open. Only one that is raised for it says stop.
      if (pose === 'palm' && track.live) continue
      if (between(track, track.from) > this.width * STILL) Object.assign(track, { since: now, from: { x: track.x, y: track.y } })
      if (!this.acts.means(pose)) continue
      track.held = Math.min(1, Math.max(0, (now - track.since - LEAD) / HOLD))
      if (track.held < 1) continue
      track.held = 0
      track.spent = true
      this.acts.sign(pose)
    }
  }
}
