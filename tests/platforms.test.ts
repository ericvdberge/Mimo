import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

test('no agent or tool is about one platform: how things go there is up to the project', () => {
  for (const folder of ['server/agents', 'server/tools']) {
    for (const file of readdirSync(folder)) assert.doesNotMatch(readFileSync(`${folder}/${file}`, 'utf8'), /github|gitlab|azure|bitbucket/i, `${folder}/${file}`)
  }
})
