import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { Nearby, WINDOW } from '../server/utils/nearby.ts'

const YOU = -25
const TV = -39

let nearby: Nearby
/** Everything that was heard, one window after another. */
let sound: number[]
let heard: boolean[]

/** Someone who talks this loud for a while. Without a loudness nobody does. */
function talk(seconds: number, loud?: number) {
  const first = heard.length
  for (let i = 0; i < seconds * 16000 / WINDOW; i++) {
    const window = new Float32Array(WINDOW).fill(10 ** ((loud ?? -80) / 20))
    sound.push(...window)
    heard.push(nearby.hear(window, loud !== undefined))
  }
  return heard.slice(first).includes(true)
}
/** Whether anything is left of a stretch, in seconds, of the sound that goes to the recognizer. */
function left(from: number, to: number) {
  const samples = nearby.only(new Float32Array(sound), 0)
  return samples.subarray(from * 16000, to * 16000).some(sample => Math.abs(sample) > 0.001)
}

function start(close: number | null) {
  nearby = new Nearby(close)
  sound = []
  heard = []
}
beforeEach(() => start(YOU))

test('a voice close by is heard, one further away is not', () => {
  assert.equal(talk(20, TV), false)
  assert.equal(talk(1, YOU), true)
})

test('you can talk a little softer than usual', () => {
  assert.equal(talk(1, YOU - 7), true)
})

test('the television does not keep your message going', () => {
  talk(1, YOU)
  talk(1, TV)
  assert.equal(talk(5, TV), false)
})

test('the soft end of a sentence is still yours', () => {
  talk(1, YOU)
  assert.equal(talk(1, YOU - 11), true)
  assert.ok(left(1.8, 2))
})

test('what others say before and after you is left out', () => {
  talk(3, TV)
  talk(1, YOU)
  talk(2, TV)
  assert.ok(!left(0, 2.5))
  assert.ok(left(3, 4))
  assert.ok(!left(4.6, 6))
})

test('a thump on the desk is not a voice close by', () => {
  talk(2, TV)
  assert.equal(talk(0.05, YOU + 10), false)
  assert.equal(talk(1, TV), false)
})

test('as long as it does not know you, the loudest voice is yours', () => {
  start(null)
  talk(3, TV)
  talk(1, YOU)
  talk(1, TV)
  assert.equal(talk(3, TV), false)
  assert.ok(!left(0, 2.5))
  nearby.learn(nearby.finish())
  assert.ok(Math.abs(nearby.close! - YOU) < 0.1)
  assert.equal(talk(5, TV), false)
})

test('it follows you when you sit back, and one shout does not make it deaf', () => {
  for (let i = 0; i < 6; i++) {
    assert.equal(talk(1, YOU - 6), true)
    nearby.learn(nearby.finish())
  }
  assert.ok(nearby.close! < YOU - 4)
  start(YOU)
  talk(1, YOU + 12)
  nearby.learn(nearby.finish())
  assert.equal(talk(1, YOU), true)
})

test('it still knows what is what after the oldest sound is dropped', () => {
  talk(3, TV)
  const windows = 60
  nearby.forget(windows)
  sound.splice(0, windows * WINDOW)
  const before = sound.length / 16000
  talk(1, YOU)
  assert.ok(!left(0, before - 0.5))
  assert.ok(left(before, before + 1))
})
