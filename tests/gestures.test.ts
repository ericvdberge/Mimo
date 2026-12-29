import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { HandControl } from '../composables/gestures/HandControl.ts'
import { readHand, type Reading, type Spot } from '../composables/gestures/reading.ts'

/** What the recognizer made of nine pictures of hands. */
const HANDS: Record<string, { aspect: number; gesture: string; spots: number[][]; joints: number[][] }>
  = JSON.parse(readFileSync(new URL('hands.json', import.meta.url), 'utf8'))
const spots = (list: number[][]): Spot[] => list.map(([x, y, z]) => ({ x: x!, y: y!, z: z! }))
const read = (name: string) => {
  const hand = HANDS[name]!
  return readHand({ gesture: hand.gesture, spots: spots(hand.spots), joints: spots(hand.joints) }, hand.aspect)!
}

test('a finger that is up points, whichever way it is turned', () => {
  assert.equal(read('pointing').pose, 'steer')
  assert.equal(read('pointingAside').pose, 'steer')
  // The other fingers are not folded all the way.
  assert.equal(read('pointingLoosely').pose, 'steer')
  for (const name of ['thumb', 'fist', 'palm', 'pinching']) assert.notEqual(read(name).pose, 'steer', name)
})

test('a thumb and an open hand are signs', () => {
  assert.equal(read('thumb').pose, 'thumb')
  // This fist points at the camera, so from wrist to knuckles it looks like nothing.
  assert.equal(read('thumbAhead').pose, 'thumb')
  assert.equal(read('palm').pose, 'palm')
})

test('only thumb and finger together make a pinch, not a fist', () => {
  assert.ok(read('pinching').gap < 0.38 && !read('pinching').curled)
  assert.ok(read('almost').gap > 0.46)
  assert.ok(read('thumb').gap > 0.46)
  // Thumb and finger are close together here as well.
  assert.ok(read('fist').gap < 0.38 && read('fist').curled)
})

test('someone in the background is left out', () => {
  const { gesture, joints, aspect, spots: near } = HANDS.pointing!
  const far = near.map(([x, y, z]) => [0.5 + x! / 8, 0.5 + y! / 8, z!])
  assert.equal(readHand({ gesture, spots: spots(far), joints: spots(joints) }, aspect), null)
})

// What hands do over time ---------------------------------------------------

const POINT = { pose: 'steer', gap: 0.8, curled: false } as const
const PINCH = { pose: 'other', gap: 0.25, curled: false } as const
const THUMB = { pose: 'thumb', gap: 0.66, curled: true } as const
const PALM = { pose: 'palm', gap: 0.75, curled: false } as const

let did: string[] = []
let now = 0
let useful = true
let control: HandControl
let pulled: number[] = []
let signs = 0
let pressed = 0
/** What the page says about how far a hand can move and still click. */
let slack = 0.024

beforeEach(() => {
  did = []
  pulled = []
  now = 1000
  signs = 0
  useful = true
  slack = 0.024
  // Only what is new, or every frame would be in the list.
  const note = (what: string) => { if (did.at(-1) !== what) did.push(what) }
  control = new HandControl({
    hover: () => note('hover'),
    leave: () => note('leave'),
    press: ({ x }) => {
      pressed = x
      note('press')
      return slack
    },
    drag: () => note('drag'),
    release: clean => note(clean ? 'release' : 'cancel'),
    stretch: (_, total) => { note('stretch'); pulled.push(total) },
    settle: () => note('settle'),
    means: () => useful,
    sign: (pose) => { signs++; note(pose) },
  })
  control.resize(1000, 1000)
})

/** A camera at 30 pictures a second and a screen at 60 frames. */
function show(ms: number, ...hands: ((t: number) => Reading | null)[]) {
  for (let t = 0; t < ms; t += 1000 / 60) {
    if (Math.round(t / (1000 / 60)) % 2 === 0) control.see(hands.map(hand => hand(t / ms)).filter(hand => !!hand), now)
    control.tick(1 / 60, now)
    now += 1000 / 60
  }
}
const at = (x: number, y: number, how: Omit<Reading, 'x' | 'y'>) => () => ({ x, y, ...how })
const from = (x: number, to: number, how: Omit<Reading, 'x' | 'y'>) => (t: number) => ({ x: x + (to - x) * t, y: 0.5, ...how })

test('pointing and pinching is a click', () => {
  show(500, at(0.5, 0.5, POINT))
  show(200, at(0.505, 0.5, PINCH))
  assert.equal(control.doing, 'pinch')
  show(300, at(0.5, 0.505, POINT))
  assert.deepEqual(did, ['hover', 'press', 'release', 'hover'])
})

test('a pinch is about what you pointed at, also when the hand shifts', () => {
  show(1000, at(0.5, 0.5, POINT))
  show(200, at(0.52, 0.5, PINCH))
  show(200, at(0.52, 0.5, POINT))
  assert.equal(Math.round(pressed), 500)
  assert.deepEqual(did, ['hover', 'press', 'release', 'hover'])
})

/** Fingers that close or open, as a camera sees it: over a few pictures, and the hand goes along. */
const closing = (x: number, to: number) => (t: number) => ({ x: x + (to - x) * t, y: 0.5, pose: t < 0.3 ? 'steer' : 'other', gap: 0.8 - 0.55 * t, curled: false }) as const
const opening = (x: number, to: number) => (t: number) => closing(to, x)(1 - t)

test('fingers that close do not take along what you point at', () => {
  show(800, at(0.5, 0.5, POINT))
  show(200, closing(0.5, 0.54))
  show(150, at(0.54, 0.5, PINCH))
  assert.ok(Math.abs(pressed - 500) < 8, `${pressed}`)
  show(200, opening(0.54, 0.5))
  assert.deepEqual(did, ['hover', 'press', 'release', 'hover'])
})

test('a button forgives more movement than something that scrolls', () => {
  const pinch = () => {
    did = []
    show(500, at(0.5, 0.5, POINT))
    show(200, closing(0.5, 0.52))
    show(200, from(0.52, 0.57, PINCH))
    show(200, opening(0.57, 0.5))
    return did
  }
  assert.deepEqual(pinch(), ['hover', 'press', 'drag', 'release', 'hover'])
  slack = 0.08
  assert.deepEqual(pinch(), ['hover', 'press', 'release', 'hover'])
})

test('a thumb that is always near the finger does not hold the pointer back', () => {
  const near = { ...POINT, gap: 0.5 }
  show(1500, at(0.3, 0.5, near))
  show(300, from(0.3, 0.35, near))
  show(300, at(0.35, 0.5, near))
  assert.ok(Math.abs(control.tracks[0]!.x - 350) < 5, `${control.tracks[0]!.x}`)
})

test('a hand that rests with its fingers together does not get in the way of a click', () => {
  const rests = at(0.2, 0.9, PINCH)
  show(1500, rests)
  show(800, rests, at(0.6, 0.5, POINT))
  assert.equal(control.doing, 'point')
  show(200, rests, at(0.6, 0.5, PINCH))
  assert.equal(control.doing, 'pinch')
  assert.equal(Math.round(pressed), 600)
  show(300, rests, at(0.6, 0.5, POINT))
  assert.deepEqual(did, ['hover', 'press', 'release', 'hover'])
})

test('a hand that joins one that already pinches can stretch', () => {
  show(500, at(0.4, 0.5, POINT))
  show(1500, at(0.4, 0.5, PINCH), at(0.6, 0.5, { ...POINT, pose: 'other' }))
  show(500, at(0.4, 0.5, PINCH), from(0.6, 0.9, PINCH))
  assert.equal(control.doing, 'stretch')
  assert.ok(pulled.at(-1)! > 1.8, `${pulled.at(-1)}`)
})

test('a hand that never pointed does nothing, whatever it looks like', () => {
  show(500, at(0.5, 0.5, { ...POINT, pose: 'other' }))
  show(500, from(0.5, 0.8, PINCH))
  assert.deepEqual(did, [])
})

test('moving while pinching drags', () => {
  show(500, at(0.3, 0.5, POINT))
  show(500, from(0.3, 0.6, PINCH))
  assert.equal(control.doing, 'move')
  show(200, at(0.6, 0.5, POINT))
  assert.deepEqual(did, ['hover', 'press', 'drag', 'release', 'hover'])
})

test('a hand that disappears halfway does not click', () => {
  show(500, at(0.5, 0.5, POINT))
  show(200, at(0.5, 0.5, PINCH))
  show(500)
  assert.deepEqual(did, ['hover', 'press', 'cancel', 'leave'])
})

test('one missed picture is not a hand that disappears', () => {
  show(500, at(0.5, 0.5, POINT))
  show(200, at(0.5, 0.5, PINCH))
  show(120)
  show(200, at(0.5, 0.5, PINCH))
  assert.deepEqual(did, ['hover', 'press'])
})

test('a slow machine does not lose the hand between two pictures', () => {
  show(500, at(0.5, 0.5, POINT))
  control.see([at(0.5, 0.5, PINCH)()], now)
  for (let i = 0; i < 30; i++) control.tick(1 / 60, now += 1000 / 60)
  assert.deepEqual(did, ['hover', 'press'])
  for (let i = 0; i < 60; i++) control.tick(1 / 60, now += 1000 / 60)
  assert.deepEqual(did, ['hover', 'press', 'cancel', 'leave'])
})

test('two pinching hands stretch, and letting go of one of them is not a click', () => {
  show(500, at(0.4, 0.5, POINT), at(0.6, 0.5, { ...POINT, pose: 'other' }))
  show(100, at(0.4, 0.5, PINCH), at(0.6, 0.5, { ...POINT, pose: 'other' }))
  show(600, from(0.4, 0.2, PINCH), from(0.6, 0.8, PINCH))
  assert.equal(control.doing, 'stretch')
  assert.ok(pulled.at(-1)! > 2.4 && pulled.at(-1)! < 3.1, `${pulled.at(-1)}`)
  show(400, at(0.2, 0.5, PINCH), at(0.8, 0.5, POINT))
  show(400, at(0.2, 0.5, POINT), at(0.8, 0.5, POINT))
  assert.deepEqual(did, ['hover', 'press', 'cancel', 'stretch', 'settle', 'hover'])
})

test('two hands can stretch at once, without pointing first, but not click', () => {
  show(400, from(0.4, 0.3, PINCH), from(0.6, 0.7, PINCH))
  show(400, at(0.3, 0.5, PINCH), at(0.7, 0.5, { ...POINT, pose: 'other' }))
  show(400, at(0.3, 0.5, { ...POINT, pose: 'other' }), at(0.7, 0.5, { ...POINT, pose: 'other' }))
  assert.deepEqual(did, ['stretch', 'settle'])
})

test('a thumb counts once, after it has been held up', () => {
  show(700, at(0.5, 0.5, THUMB))
  assert.deepEqual(did, [])
  show(2500, at(0.5, 0.5, THUMB))
  assert.deepEqual([did, signs], [['thumb'], 1])
  show(300, at(0.5, 0.5, { ...POINT, pose: 'other' }))
  show(1500, at(0.5, 0.5, THUMB))
  assert.equal(signs, 2)
})

test('a thumb that waves about, or means nothing now, does not count', () => {
  show(1500, t => ({ x: 0.5 + 0.3 * Math.sin(t * 20), y: 0.5, ...THUMB }))
  useful = false
  show(1500, at(0.5, 0.5, THUMB))
  assert.deepEqual(did, [])
})

test('an open hand says stop when it is raised for that, not when it was pointing', () => {
  show(500, at(0.5, 0.5, POINT))
  show(2000, at(0.5, 0.5, PALM))
  assert.deepEqual(did, ['hover'])
  show(500)
  show(1500, at(0.5, 0.5, PALM))
  assert.deepEqual(did, ['hover', 'leave', 'palm'])
})

test('a sign survives a moment of doubt, but not another gesture', () => {
  show(700, at(0.5, 0.5, THUMB))
  show(200, at(0.5, 0.5, { ...THUMB, pose: 'other' }))
  show(300, at(0.5, 0.5, THUMB))
  assert.equal(signs, 1)
  show(500)
  show(700, at(0.5, 0.5, THUMB))
  show(200, at(0.5, 0.5, POINT))
  show(300, at(0.5, 0.5, THUMB))
  assert.equal(signs, 1)
})

test('one hand that is seen twice is still one hand', () => {
  show(500, at(0.5, 0.5, POINT))
  show(300, at(0.5, 0.5, PINCH), at(0.53, 0.55, PINCH))
  assert.equal(control.doing, 'pinch')
  assert.deepEqual(pulled, [])
})

test('the double of a hand does not take over from the hand that points', () => {
  const double = { ...POINT, pose: 'other' } as const
  show(500, at(0.5, 0.5, POINT))
  show(80, at(0.5, 0.5, POINT), at(0.6, 0.5, double))
  show(500, at(0.56, 0.5, double))
  assert.equal(control.doing, 'point')
  assert.deepEqual(did, ['hover'])
})

test('a hand that is only there for a moment does not zoom', () => {
  show(500, at(0.5, 0.5, POINT))
  show(80, at(0.5, 0.5, POINT), at(0.3, 0.8, PINCH))
  show(300, at(0.5, 0.5, POINT))
  assert.deepEqual(did, ['hover'])
  show(80, at(0.5, 0.5, PINCH), at(0.3, 0.8, PINCH))
  show(300, at(0.5, 0.5, PINCH))
  assert.equal(control.doing, 'pinch')
  assert.deepEqual(did, ['hover', 'press'])
})
