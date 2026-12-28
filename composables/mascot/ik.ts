import { Vector3 } from 'three'

const _dir = new Vector3()
const _pole = new Vector3()

export const MAX_STRETCH = 1.42

/**
 * Two-bone reach. Writes the elbow and the hand position actually achieved.
 * Past full extension the arm stretches a little, cartoon style, before it gives up.
 */
export function solveReach(
  shoulder: Vector3,
  target: Vector3,
  pole: Vector3,
  upper: number,
  fore: number,
  elbow: Vector3,
  hand: Vector3,
) {
  const length = upper + fore
  _dir.copy(target).sub(shoulder)
  const wanted = Math.max(0.06, _dir.length())
  _dir.divideScalar(wanted)
  const distance = Math.min(wanted, length * MAX_STRETCH)
  hand.copy(shoulder).addScaledVector(_dir, distance)

  const stretch = Math.max(1, distance / (length * 0.995))
  const a = upper * stretch
  const b = fore * stretch
  const along = (a * a - b * b + distance * distance) / (2 * distance)
  const height = Math.sqrt(Math.max(0, a * a - along * along))

  _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir))
  if (_pole.lengthSq() < 1e-6) _pole.set(0, -1, 0).addScaledVector(_dir, _dir.y)
  _pole.normalize()
  elbow.copy(shoulder).addScaledVector(_dir, along).addScaledVector(_pole, height)
}
