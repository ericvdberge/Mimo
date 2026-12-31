import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { titleOf } from '../shared/desk.ts'
import { aProject } from './a-job.ts'
import { catchUp, changedAtHome, lendPackages, makeCopy, removeCopy, takeOver, workOf } from '../server/orchestrator/copies.ts'

// Copies go in the home folder, and these tests should leave yours alone.
const home = mkdtempSync(join(tmpdir(), 'mimo-home-'))
process.env.HOME = process.env.USERPROFILE = home
after(() => rmSync(home, { recursive: true, force: true }))

const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8')
const out = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })

async function aCopy(id: string) {
  const project = aProject()
  return { ...project, copy: await makeCopy(project.root, id, 'Dónker thema!') }
}

test('a copy has a branch of its own, and starts at the last commit', async () => {
  const project = aProject()
  project.write('src/b.ts', 'not committed\n')
  const copy = await makeCopy(project.root, 'aaaa-1', 'Dónker thema!')
  assert.equal(copy.top, join(home, '.mimo', 'aaaa-1'))
  assert.equal(copy.branch, 'mimo/donker-thema-aaaa')
  assert.equal(read(copy.root, 'src/b.ts'), 'one\ntwo\n')
  assert.deepEqual((await workOf(copy)).files, [])
})

test('taking over puts the work next to your own changes, and stages nothing', async () => {
  const { root, write, copy } = await aCopy('bbbb-1')
  writeFileSync(join(copy.root, 'src/a.ts'), read(copy.root, 'src/a.ts').replace('line 1\n', 'line één\n'))
  writeFileSync(join(copy.root, 'new ü.ts'), 'new\n')
  // The same file, somewhere else in it.
  write('src/a.ts', read(root, 'src/a.ts').replace('line 12', 'mine'))
  assert.deepEqual(await changedAtHome(copy), ['src/a.ts'])
  assert.deepEqual((await workOf(copy)).files, [{ path: 'new ü.ts', added: 1, removed: 0 }, { path: 'src/a.ts', added: 1, removed: 1 }])

  const taken = await takeOver('bbbb-1', copy)
  assert.deepEqual(taken.files.sort(), ['new ü.ts', 'src/a.ts'])
  assert.match(read(root, 'src/a.ts'), /line één[^]*mine/)
  assert.equal(read(root, 'new ü.ts'), 'new\n')
  assert.equal(out(root, 'diff', '--cached'), '')

  // What was taken over is not offered again, and what comes after it is.
  copy.base = taken.base
  assert.deepEqual((await workOf(copy)).files, [])
  writeFileSync(join(copy.root, 'new ü.ts'), 'newer\n')
  assert.deepEqual((await takeOver('bbbb-1', copy)).files, ['new ü.ts'])
  assert.equal(read(root, 'new ü.ts'), 'newer\n')
  assert.match(read(root, 'src/a.ts'), /mine/)
})

test('with the same line changed twice nothing is taken over, until the copy has sorted it out', async () => {
  const { root, write, copy } = await aCopy('cccc-1')
  writeFileSync(join(copy.root, 'src/b.ts'), 'one\ntheirs\n')
  write('src/b.ts', 'one\nmine\n')
  const taken = await takeOver('cccc-1', copy)
  assert.deepEqual([taken.files, taken.clashes], [[], ['src/b.ts']])
  assert.equal(read(root, 'src/b.ts'), 'one\nmine\n')

  copy.base = (await catchUp('cccc-1', copy)).base
  assert.match(read(copy.root, 'src/b.ts'), /<<<<<<<[^]*mine[^]*=======[^]*theirs[^]*>>>>>>>/)
  assert.equal(read(root, 'src/b.ts'), 'one\nmine\n')
  writeFileSync(join(copy.root, 'src/b.ts'), 'one\nmine and theirs\n')
  assert.deepEqual((await takeOver('cccc-1', copy)).files, ['src/b.ts'])
  assert.equal(read(root, 'src/b.ts'), 'one\nmine and theirs\n')
})

test('a copy borrows the packages, and throwing it away leaves them alone', async () => {
  const project = aProject()
  project.write('.gitignore', 'node_modules/\n')
  mkdirSync(join(project.root, 'node_modules/thing'), { recursive: true })
  project.write('node_modules/thing/index.js', 'thing\n')
  project.git('add', '.gitignore')
  project.git('commit', '-q', '-m', 'Ignore')
  const copy = await makeCopy(project.root, 'dddd-1', 'x')
  lendPackages(copy)
  assert.equal(read(copy.root, 'node_modules/thing/index.js'), 'thing\n')
  assert.deepEqual((await workOf(copy)).files, [])

  await removeCopy('dddd-1', copy)
  assert.ok(!existsSync(copy.top))
  assert.equal(read(project.root, 'node_modules/thing/index.js'), 'thing\n')
  assert.equal(out(project.root, 'worktree', 'list').trim().split('\n').length, 1)
  assert.equal(out(project.root, 'branch', '--list', 'mimo/*'), '')
  assert.equal(out(project.root, 'for-each-ref', 'refs/mimo'), '')
})

test('git may use long paths, for the copy and for everything that runs in it', async () => {
  const { project } = aProject()
  assert.equal((await project.git('config', '--get', 'core.longpaths')).trim(), 'true')
})

test('Windows line endings survive taking over', async () => {
  const project = aProject()
  project.git('config', 'core.autocrlf', 'true')
  const copy = await makeCopy(project.root, 'ffff-1', 'x')
  assert.equal(read(copy.root, 'src/b.ts'), 'one\r\ntwo\r\n')
  writeFileSync(join(copy.root, 'src/b.ts'), 'one\r\ntwo\r\nthree\r\n')
  project.write('src/b.ts', 'one\r\ntwo\r\n')
  project.write('src/a.ts', read(copy.root, 'src/a.ts').replace('line 1\r', 'mine\r'))
  assert.deepEqual((await takeOver('ffff-1', copy)).files, ['src/b.ts'])
  assert.equal(read(project.root, 'src/b.ts'), 'one\r\ntwo\r\nthree\r\n')
  assert.match(read(project.root, 'src/a.ts'), /^mine\r\nline 2\r\n/)
})

test('a project can be one folder of a larger repository', async () => {
  const project = aProject()
  const copy = await makeCopy(join(project.root, 'src'), 'eeee-1', 'x')
  assert.equal(copy.root, join(copy.top, 'src'))
  assert.ok(existsSync(join(copy.root, 'a.ts')))
})

test('a title is the start of the request', () => {
  assert.equal(titleOf('Maak een donkere modus. En test het ook even.'), 'Maak een donkere modus')
  assert.equal(titleOf('Kun je ervoor zorgen dat de timer stopt zodra hij op nul staat?'), 'Kun je ervoor zorgen dat de timer…')
})
