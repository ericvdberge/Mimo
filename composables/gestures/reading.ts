/** Makes sense of one hand in one picture. Pure, so it can be tested without a camera. */

export interface Spot { x: number; y: number; z: number }

/** A hand as the recognizer reports it: 21 joints, always in the same order. */
export interface SeenHand {
  /** What the model calls it, such as `Thumb_Up`, or `None`. */
  gesture: string
  /** Where the joints are in the picture, 0 to 1. */
  spots: Spot[]
  /** The same joints in space, in metres. These do not change when the hand turns away. */
  joints: Spot[]
}

/** `steer` is a finger that is up, `thumb` and `palm` mean something when held, and `other` is everything else. */
export type Pose = 'steer' | 'thumb' | 'palm' | 'other'

export interface Reading {
  /** Where it is on the screen, 0 to 1. The picture is a mirror, so your right is right. */
  x: number
  y: number
  pose: Pose
  /** From thumb to index finger, in hand sizes. About 0.3 when they touch, 0.8 when they do not. */
  gap: number
  /** True when the index finger is folded into the hand, as in a fist. */
  curled: boolean
}

const WRIST = 0
const THUMB_TIP = 4
const INDEX = 5
const MIDDLE = 9
const LITTLE = 17
/** For every finger: the joint halfway, and the tip. */
const FINGERS = { index: [6, 8], middle: [10, 12], ring: [14, 16], little: [18, 20] } as const

/** The part of the picture that covers the screen. The edges are hard to reach, and low down is the desk. */
const FIELD = { left: 0.15, right: 0.85, top: 0.14, bottom: 0.72 }
/** Smaller than this, as a share of the height of the picture, is someone in the background. */
const SMALLEST = 0.06

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const within = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)))

/** Returns nothing for a hand that is too far away. `aspect` is the width of the picture over its height. */
export function readHand({ gesture, spots, joints }: SeenHand, aspect: number): Reading | null {
  const across = (a: number, b: number) => Math.hypot((spots[a]!.x - spots[b]!.x) * aspect, spots[a]!.y - spots[b]!.y)
  // A fist that points at the camera looks short, but it is as wide as ever.
  if (Math.max(across(WRIST, MIDDLE), 1.25 * across(INDEX, LITTLE)) < SMALLEST) return null

  /** Above 1.1 the finger is straight. It is about 0.9 in a pinch, and 0.7 in a fist. */
  const reach = ([halfway, tip]: readonly [number, number]) => apart(joints[tip]!, joints[WRIST]!) / apart(joints[halfway]!, joints[WRIST]!)
  // The model knows a finger that is straight up. The joints tell about the ones it does not know, such as one that points aside.
  const folded = gesture === 'Pointing_Up' || (reach(FINGERS.ring) < 1 && reach(FINGERS.little) < 1.05)
  const pointing = reach(FINGERS.index) > 1.12 && folded
  return {
    // The knuckle hardly moves when you pinch, so what you aimed at stays aimed at.
    x: 1 - within(spots[INDEX]!.x, FIELD.left, FIELD.right),
    y: within(spots[INDEX]!.y, FIELD.top, FIELD.bottom),
    pose: gesture === 'Thumb_Up' ? 'thumb' : gesture === 'Open_Palm' ? 'palm' : pointing ? 'steer' : 'other',
    gap: apart(joints[THUMB_TIP]!, joints[FINGERS.index[1]]!) / apart(joints[WRIST]!, joints[MIDDLE]!),
    curled: reach(FINGERS.index) < 0.78,
  }
}
