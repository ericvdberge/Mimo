import assert from 'node:assert/strict'
import { test } from 'node:test'
import { yesOrNo } from '../composables/companion/hearing.ts'

test('a plain yes lets a command run', () => {
  for (const text of ['Yes', 'yes, go ahead.', 'Ja hoor', 'Ja, doe maar!', 'Oké', 'Go ahead', 'Ga je gang', 'Is goed', 'Yes please']) assert.equal(yesOrNo(text), 'yes', text)
})

test('a plain no does not', () => {
  for (const text of ['No', 'No, thanks', 'Nee', 'Nee, doe maar niet', "Don't", 'Liever niet', 'nope']) assert.equal(yesOrNo(text), 'no', text)
})

test('anything more is a message of its own', () => {
  for (const text of ['', '…', 'No, use the other branch', 'Yes but on main', 'Ja maar eerst de tests', 'thanks', 'hoor', 'Mag dat?', 'yesterday', 'what does it do']) assert.equal(yesOrNo(text), null, text)
})
