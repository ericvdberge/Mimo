import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Artifact, ReviewComment } from '../shared/artifact.ts'
import { mimo } from '../server/agents/mimo.ts'
import { saveProgress } from '../server/utils/reviews.ts'
import { beginStep, forgotten } from '../server/utils/test-plan.ts'
import { aJob, aProject } from './a-job.ts'

const scene = { line: 'How it goes', steps: [{ icon: 'person', who: 'You', does: 'click' }, { icon: 'server', who: 'The server', does: 'answers' }] }
const part = (title: string, file: string, notes: object[] = []) => ({ title, goal: 'So it works', focus: 2, changes: [{ file }], notes })

test('Mimo has every tool there is, and each says what it is busy with', async () => {
  const written = readdirSync('server/tools').filter(file => file !== 'tool.ts').map(file => /name: '(\w+)'/.exec(readFileSync(`server/tools/${file}`, 'utf8'))?.[1])
  assert.deepEqual(mimo.tools.map(({ name }) => name).sort(), written.sort())
  for (const { name, doing } of mimo.tools) assert.ok(doing.en && doing.nl, name)
  const { client } = await aJob(aProject())
  assert.equal((await client.listTools()).tools.length, mimo.tools.length)
})

test('Claude hears where the test environment is, if there is one', async () => {
  const about = async (config: object) => (await (await aJob(aProject(config))).client.listTools()).tools.find(({ name }) => name === 'use_browser')!.description!
  assert.match(await about({ site: 'https://test.example.com' }), /is at https:\/\/test\.example\.com/)
  assert.doesNotMatch(await about({}), /test environment of this project is at/)
})

test('show_changes hands over what is not committed, and nothing when there is nothing', async () => {
  const place = aProject()
  const { use, heard, job } = await aJob(place, { language: 'nl' })
  assert.match((await use('show_changes', { title: 'Changes', message: 'None' })).text, /nothing was shown/)
  assert.deepEqual([heard('present'), job.journal], [[], []])

  place.write('src/a.ts', 'new\n')
  place.write('src/c.ts', 'see\n')
  await use('show_changes', { title: 'Changes', message: 'All' })
  await use('show_changes', { title: 'Changes', message: 'One', files: ['src/c.ts'] })
  const [all, one] = heard('present').map(({ artifact }) => artifact)
  assert.ok(all?.type === 'git-diff' && one?.type === 'git-diff')
  assert.equal(all.project, place.id)
  assert.equal(all.data.branch, 'feature')
  assert.match(all.data.patch, /src\/a\.ts[^]*src\/c\.ts/)
  assert.doesNotMatch(one.data.patch, /src\/a\.ts/)
  assert.deepEqual(job.journal.map(({ label }) => label), ['Wijzigingen laten zien'])
})

test('run_tests says what failed, and only shows it when asked', async () => {
  const report = { testResults: [{ name: 'a.spec.ts', assertionResults: [{ title: 'adds', status: 'passed' }, { title: 'counts', status: 'failed', failureMessages: ['expected 1\nat line 3'] }] }] }
  const place = aProject({ test: 'node report.cjs {report}' })
  place.write('report.cjs', `require('fs').writeFileSync(process.argv[2], ${JSON.stringify(JSON.stringify(report))})`)
  const { use, heard, job } = await aJob(place)
  assert.equal((await use('run_tests', { title: 'Tests', show: false })).text, '1 passed, 1 failed.\n- counts: expected 1')
  assert.deepEqual([heard('present'), heard('state')], [[], []])
  await use('run_tests', { title: 'Tests' })
  assert.equal(heard('present')[0]?.artifact.type, 'test-results')
  assert.equal(heard('state')[0]?.state, 'ERROR')
  assert.equal(job.journal[0]?.detail, '1 passed, 1 failed')
})

test('what goes wrong in a tool is something Claude hears about, not the end of the turn', async () => {
  const { use, heard } = await aJob(aProject({ test: 'node -e "console.log(\'no such runner\')"' }))
  const { text, failed } = await use('run_tests', { title: 'Tests' })
  assert.ok(failed)
  assert.match(text, /did not produce a report\.\nno such runner/)
  assert.deepEqual(heard('present'), [])
})

test('use_browser goes nowhere without a yes', async () => {
  const { use, heard, job } = await aJob(aProject(), {}, ['no'])
  assert.match((await use('use_browser')).text, /say where to go/)
  const { text, failed } = await use('use_browser', { address: 'https://shop.example.com/cart' })
  assert.ok(failed)
  assert.match(text, /rather not have you work there/)
  const { kind, what, always } = heard('ask')[0]!.question
  assert.deepEqual([kind, what, always], ['site', 'https://shop.example.com/cart', 'shop.example.com'])
  assert.deepEqual([job.sites.size, job.sitesForNow.size, job.journal.length], [0, 0, 0])
})

test('a test plan shows every step as it goes, and only what really happened', async () => {
  const place = aProject()
  const { use, heard, job } = await aJob(place)
  const plan = { title: 'Ordering', steps: ['Open the shop', 'Order', 'Pay'].map(name => ({ name, expect: 'It works' })) }
  const shown = (artifact?: Artifact) => (artifact?.type === 'test-results' ? artifact.data.suites[0]!.cases.map(({ status }) => status).join(' ') : '')
  const now = () => shown(heard('update').at(-1)?.artifact)

  assert.match((await use('use_browser', { address: '/', test: 1 })).text, /no test plan/)
  await use('make_test_plan', plan)
  assert.equal(shown(heard('present')[0]?.artifact), 'waiting waiting waiting')
  assert.match((await use('check_test_step', { step: 1, result: 'passed', seen: 'Fine' })).text, /not done step 1/)
  assert.match((await use('check_test_step', { step: 4, result: 'skipped', seen: 'Fine' })).text, /no step 4/)
  assert.deepEqual(heard('update'), [])

  const first = beginStep(job, 1)
  assert.equal(now(), 'running waiting waiting')
  assert.match((await use('check_test_step', { step: 1, result: 'passed', seen: 'Fine' })).text, /not seen the page/)
  first.seen = true
  assert.match((await use('check_test_step', { step: 1, result: 'passed', seen: 'Fine' })).text, /Still to do: 2, 3/)
  beginStep(job, 2)
  assert.equal(now(), 'passed running waiting')

  // Going on without a result would leave the panel behind.
  job.tests.plan!.tried.get(2)!.seen = true
  assert.throws(() => beginStep(job, 3), /Step 2 has no result yet/)
  assert.match((await use('use_browser', { address: '/' })).text, /set test to the number.*Still to do: 2, 3/)
  assert.match(forgotten(job)!, /step 2, 3 has no result/)
  // At a login page it did not see the step, so it may wait for them.
  beginStep(job, 2)
  assert.equal(forgotten(job), undefined)

  // They had to log in, so it goes on in another request. The plan comes along.
  job.remember('44444444-4444-4444-8444-444444444444')
  const later = await aJob(place, { session: '44444444-4444-4444-8444-444444444444' })
  assert.equal(forgotten(later.job), undefined)
  beginStep(later.job, 3)
  assert.equal(shown(later.heard('present')[0]?.artifact), 'passed waiting running')
  assert.equal(later.heard('present')[0]!.artifact.id, heard('present')[0]!.artifact.id)
  await later.use('check_test_step', { step: 3, result: 'skipped', seen: 'Nothing to pay' })
  beginStep(later.job, 2)
  assert.deepEqual(later.heard('state'), [])
  assert.match((await later.use('check_test_step', { step: 2, result: 'failed', seen: 'An error' })).text, /1 passed, 1 failed, 1 skipped/)
  assert.deepEqual(later.heard('state').map(({ state }) => state), ['ERROR'])
  assert.equal(shown(heard('present')[0]?.artifact), 'waiting waiting waiting')
})

test('a test plan is as long as it needs to be', async () => {
  const { use, heard } = await aJob(aProject())
  assert.match((await use('make_test_plan', { title: 'All of it', steps: Array.from({ length: 60 }, (_, i) => ({ name: `Step ${i + 1}`, expect: 'It works' })) })).text, /with 60 steps/)
  const plan = heard('present')[0]?.artifact
  assert.ok(plan?.type === 'test-results')
  assert.equal(plan.data.suites[0]!.cases.length, 60)
})

test('show_activity lists what was done', async () => {
  const { use, heard, job } = await aJob(aProject())
  assert.match((await use('show_activity', { title: 'Done' })).text, /nothing was shown/)
  job.log('Looked around', 'src')
  assert.match((await use('show_activity', { title: 'Done' })).text, /Looked around \(src\)/)
  assert.equal(heard('present').length, 1)
})

const comment = (more: object = {}) => ({ id: crypto.randomUUID(), file: 'src/a.ts', line: 6, removed: false, messages: [{ by: 'you' as const, text: 'Shorter?' }], files: ['src/a.ts'], ...more })

test('a comment is only fixed when something changed for it', async () => {
  const place = aProject()
  const { use, heard, job } = await aJob(place, { comment: comment() })
  assert.ok((await use('answer_comment', { reply: 'Done', fixed: true })).failed)
  // Someone else changed something. That does not count.
  place.write('src/b.ts', 'other\n')
  assert.ok((await use('answer_comment', { reply: 'Done', fixed: true })).failed)
  // Said to be changed, and it is the same as it was.
  place.git('checkout', '-q', 'src/b.ts')
  job.comment!.touched.add('src/a.ts')
  assert.ok((await use('answer_comment', { reply: 'Done', fixed: true })).failed)
  assert.deepEqual(heard('comment'), [])

  place.write('src/a.ts', 'short\n')
  assert.ok(!(await use('answer_comment', { reply: 'Done', fixed: true })).failed)
  const [answer] = heard('comment')
  assert.ok(answer?.fixed)
  assert.match(answer.changes!.patch, /\+short/)
})

test('a question about a line can be answered without changing anything', async () => {
  const { use, heard } = await aJob(aProject(), { comment: comment() })
  await use('answer_comment', { reply: 'Because', fixed: false })
  assert.deepEqual(heard('comment').map(({ text, fixed }) => [text, fixed]), [['Because', false]])
})

test('a review goes from reading everything to a verdict with every comment', async () => {
  const place = aProject()
  const { use, heard, tookLong } = await aJob(place)
  const plan = { before: scene, after: scene, parts: [part('Louder', 'src/a.ts', [{ file: 'src/a.ts', line: 5, title: 'Why loud?', text: 'It shouts.' }]), part('Longer', 'src/b.ts')] }

  for (const [tool, input] of [['read_changes', {}], ['read_whole_file', { file: 'src/a.ts' }], ['start_review', plan]] as const) {
    assert.match((await use(tool, input)).text, /Start with open_changes/)
  }
  assert.match((await use('open_changes')).text, /^feature\n[^]*2 changed files/)
  assert.match((await use('start_review', plan)).text, /not read all of it/)
  assert.match((await use('read_changes')).text, /5\+ LINE 6[^]*That was everything/)
  assert.match((await use('read_whole_file', { file: 'src/b.ts' })).text, /one\ntwo/)
  assert.deepEqual(heard('walk'), [])
  assert.match((await use('start_review', plan)).text, /the 2 parts, with your 1 notes/)
  const { walk } = heard('walk')[0]!
  assert.deepEqual(walk.parts.map(({ title, files }) => [title, files]), [['Louder', ['src/a.ts']], ['Longer', ['src/b.ts']]])

  // They ask for it in their own words, in another request.
  assert.match((await use('review_finished', { done: true, seen: 'It', reply: 'Done' })).text, /Start with finish_review/)
  const open: ReviewComment = { id: 'c1', file: 'src/a.ts', line: 6, code: 'LINE 6', status: 'open', messages: [{ by: 'you', text: 'Too loud' }] }
  saveProgress(place.id, walk.id, { seen: [], fresh: {}, shown: true, comments: [open, { ...open, id: 'c2', status: 'fixed' }] })
  const later = await aJob(place)
  assert.ok(!later.tookLong())
  const asked = await later.use('finish_review', { ending: 'wait' })
  assert.match(asked.text, /Too loud/)
  assert.ok(later.tookLong())
  assert.match((await later.use('review_finished', { done: true, seen: 'It', reply: 'Done' })).text, /Not everything is there yet: comment 1\./)
  assert.deepEqual(later.heard('finished'), [])
  await later.use('review_finished', { done: true, seen: 'It', reply: 'Done', comments: [1] })
  assert.deepEqual(later.heard('finished').map(({ ending, done, comments }) => ({ ending, done, comments })), [{ ending: 'wait', done: true, comments: ['c1'] }])
  assert.ok(!tookLong())
})

test('a review that could not be finished says so, and does not count as done', async () => {
  const { use, heard, job } = await aJob(aProject())
  assert.match((await use('finish_review', { ending: 'approve' })).text, /no review here/)
  job.finishing = { walk: 'w', ending: 'approve', name: 'PR 1', head: 'abc', comments: [{ id: 'c1', file: 'a.ts', text: 'Hm' }] }
  await use('review_finished', { done: false, seen: 'A login page', reply: 'Log in first' })
  assert.deepEqual(heard('finished').map(({ done, comments }) => ({ done, comments })), [{ done: false, comments: [] }])
  assert.deepEqual(job.journal, [])
})

test('changes that are not in the folder can be talked about, not fixed', async () => {
  const place = aProject()
  const { use, heard } = await aJob(place)
  await use('open_changes')
  await use('read_changes')
  await use('start_review', { before: scene, after: scene, parts: [part('All', 'src/a.ts'), part('More', 'src/b.ts')] })
  place.git('checkout', '-q', 'main')
  const about = await aJob(place, { comment: comment({ part: { walk: heard('walk')[0]!.walk.id, id: 1 } }) })
  assert.equal(about.job.live, false)
  assert.match((await about.use('answer_comment', { reply: 'Done', fixed: true })).text, /not in the project folder/)
  assert.ok(!(await about.use('answer_comment', { reply: 'It should be', fixed: false })).failed)
})
