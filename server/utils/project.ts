import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { TestResultsData } from '#shared/artifact'
import { LONG_PATHS } from './long-paths'
import { mediaDir } from './media'

/** An optional `atelier.json` in the project says how to run it. The defaults suit Vite and Vitest. */
const Settings = z.object({
  name: z.string().optional(),
  /** Starts the app on {port}. */
  dev: z.string().default('npx vite --host 127.0.0.1 --port {port} --strictPort'),
  /** Gets a fresh copy of the project ready, such as `npm ci`. Without it, a copy borrows the installed packages. */
  setup: z.string().optional(),
  /** Writes a Vitest or Jest JSON report to {report}. */
  test: z.string().default('npx vitest run --reporter=json --outputFile={report}'),
  /** A test environment, or another address where the app can be used. */
  site: z.url({ protocol: /^https?$/ }).optional(),
})

const Report = z.object({
  testResults: z.array(z.object({
    name: z.string(),
    message: z.string().optional(),
    assertionResults: z.array(z.object({
      title: z.string(),
      status: z.string(),
      duration: z.number().nullish(),
      failureMessages: z.array(z.string()).nullish(),
    })),
  })),
})

/** Project code gets a plain environment, without this app's keys and settings. */
function plainEnvironment() {
  const keep = ['PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'SHELL', 'ComSpec', 'PATHEXT']
  return { ...Object.fromEntries(keep.flatMap(key => (process.env[key] ? [[key, process.env[key]!]] : []))), ...LONG_PATHS }
}

/** A folder the companion works in. `projects.ts` keeps track of which ones there are. */
export class Project {
  readonly root: string
  readonly name: string
  /** The folder this is a copy of, if it is one. How to run it is up to that one. */
  readonly copyOf?: string
  private readonly settings: z.infer<typeof Settings>
  /** Where its app runs, once Mimo has used it in the browser. */
  host?: string
  private app: { process: ChildProcess; url: string } | null = null
  private starting: Promise<string> | null = null

  constructor(folder: string, copyOf?: string) {
    this.copyOf = copyOf
    this.root = resolve(folder)
    const home = copyOf ?? this.root
    const file = join(home, 'atelier.json')
    this.settings = Settings.parse(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
    this.name = this.settings.name ?? basename(home)
  }

  /** Where its test environment is, if it has one. */
  get site() {
    return this.settings.site
  }

  get setup() {
    return this.settings.setup
  }

  /** Runs the command that gets a fresh copy ready. */
  async setUp() {
    if (!this.settings.setup) return
    const run = this.spawn(this.settings.setup)
    let output = ''
    run.stdout?.on('data', (data) => { output = (output + data).slice(-2000) })
    run.stderr?.on('data', (data) => { output = (output + data).slice(-2000) })
    const timer = setTimeout(() => this.kill(run), 15 * 60_000)
    const code = await new Promise((done, fail) => run.on('error', fail).on('close', done)).finally(() => clearTimeout(timer))
    if (code !== 0) throw new Error(output)
  }

  /** A short path for showing, or null when it lies outside the project. */
  local(path: string) {
    const inside = relative(this.root, resolve(this.root, path))
    return inside.startsWith('..') || isAbsolute(inside) ? null : inside.replaceAll('\\', '/')
  }

  git(...args: string[]) {
    return new Promise<string>((done, fail) => {
      // Nobody is there to type a password, so git should not ask for one.
      const env = { ...process.env, ...LONG_PATHS, GIT_TERMINAL_PROMPT: '0' }
      execFile('git', args, { cwd: this.root, maxBuffer: 32 * 1024 * 1024, timeout: 120_000, env }, (error, out) => {
        // `--no-index` exits with 1 when there is a difference, which is the point.
        if (error && !(args.includes('--no-index') && error.code === 1)) fail(error)
        else done(out)
      })
    })
  }

  /** A file as it is in the folder, or in a commit. Nothing outside the project, also not through a link. */
  async read(path: string, commit?: string) {
    const local = this.local(path)
    if (!local) throw new Error('Only files inside the project are available here.')
    if (commit) {
      return new Promise<Buffer>((done, fail) => {
        execFile('git', ['show', `${commit}:./${local}`], { cwd: this.root, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, timeout: 30_000, env: { ...process.env, ...LONG_PATHS } }, (error, out) => (error ? fail(error) : done(out)))
      })
    }
    return readFile(this.real(local))
  }

  /** Changes one line of a file in the folder, counted from 1. In one go, so two at once cannot undo each other. */
  editLine(path: string, line: number, edit: (text: string) => string | null) {
    const file = this.real(path)
    const lines = readFileSync(file, 'utf8').split('\n')
    const now = edit(lines[line - 1] ?? '')
    if (now === null) throw new Error('That line is different by now.')
    writeFileSync(file, lines.with(line - 1, now).join('\n'))
  }

  /** Where a file really is, if that is inside the project. */
  private real(path: string) {
    const file = realpathSync(resolve(this.root, path))
    const inside = relative(realpathSync(this.root), file)
    if (inside.startsWith('..') || isAbsolute(inside)) throw new Error('Only files inside the project are available here.')
    return file
  }

  /** Everything that is not committed yet, new files included. */
  async changes(paths: string[] = []) {
    const only = paths.map(path => this.local(path)).filter(path => path !== null)
    // The project may be one folder of a larger repository.
    if (!only.length) only.push('.')
    const branch = (await this.git('branch', '--show-current')).trim() || 'detached'
    const tracked = await this.git('diff', '--relative', 'HEAD', '--', ...only)
    const added = (await this.git('ls-files', '--others', '--exclude-standard', '--', ...only)).split('\n').filter(Boolean)
    const fresh = await Promise.all(added.map(path => this.git('diff', '--no-index', '--', '/dev/null', path)))
    return { branch, patch: [tracked, ...fresh].filter(Boolean).join('') }
  }

  /** Everything that is different from `base`, up to `head`, or else up to what is in the folder right now. */
  async compare(base: string, head?: string) {
    // Whatever someone has set for themselves, this has to come out the same.
    const plain = ['-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false']
    const known = await this.git(...plain, 'diff', '--relative', '-M', '--no-color', '--no-ext-diff', base, ...(head ? [head] : []))
    if (head) return known
    const added = (await this.git('ls-files', '-z', '--others', '--exclude-standard')).split('\0').filter(Boolean)
    const fresh = await Promise.all(added.map(path => this.git(...plain, 'diff', '--no-color', '--no-ext-diff', '--no-index', '--', '/dev/null', path)))
    return [known, ...fresh].filter(Boolean).join('')
  }

  async test(signal: AbortSignal): Promise<TestResultsData> {
    const report = join(mediaDir, `${randomUUID()}.json`)
    let output = ''
    await new Promise<void>((done, fail) => {
      const run = this.spawn(this.settings.test.replace('{report}', report))
      const stop = () => this.kill(run)
      const timer = setTimeout(stop, 180_000)
      signal.addEventListener('abort', stop, { once: true })
      run.stdout?.on('data', (data) => { output += data })
      run.stderr?.on('data', (data) => { output += data })
      run.on('error', fail)
      run.on('close', () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', stop)
        done()
      })
    })
    const text = await readFile(report, 'utf8').catch(() => {
      throw new Error(`The tests did not produce a report.\n${output.slice(-2000)}`)
    })
    const { testResults } = Report.parse(JSON.parse(text))
    return {
      command: this.settings.test.split(' --')[0]!.replace(/^npx /, ''),
      suites: testResults.map(suite => ({
        file: this.local(suite.name) ?? basename(suite.name),
        // A file that does not even load has a message and no tests.
        cases: suite.assertionResults.length
          ? suite.assertionResults.map(test => ({
              name: test.title,
              status: test.status === 'passed' ? 'passed' as const : test.status === 'failed' ? 'failed' as const : 'skipped' as const,
              ms: Math.round(test.duration ?? 0),
              error: test.failureMessages?.[0]?.split('\n')[0],
            }))
          : [{ name: basename(suite.name), status: 'failed' as const, ms: 0, error: suite.message?.split('\n')[0] }],
      })),
    }
  }

  /** Starts the app if it is not running yet and returns its address. */
  url() {
    if (this.app) return Promise.resolve(this.app.url)
    return (this.starting ??= this.start().finally(() => { this.starting = null }))
  }

  private async start() {
    const port = await freePort()
    const url = `http://127.0.0.1:${port}`
    const run = this.spawn(this.settings.dev.replace('{port}', String(port)))
    let output = ''
    let running = true
    run.stdout?.on('data', (data) => { output = (output + data).slice(-4000) })
    run.stderr?.on('data', (data) => { output = (output + data).slice(-4000) })
    run.on('error', () => { running = false })
    run.on('close', () => {
      running = false
      this.app = null
    })
    for (let tries = 0; tries < 150 && running; tries++) {
      if (await fetch(url).then(r => r.ok, () => false)) {
        this.app = { process: run, url }
        return url
      }
      await new Promise(done => setTimeout(done, 200))
    }
    this.kill(run)
    // Newer tools refuse to run twice for one project, and say where the first one is. That one is just as good.
    const other = /another[^]*?(http:\/\/(?:localhost|127\.0\.0\.1):\d+)/i.exec(output)?.[1]
    if (other && await fetch(other).then(r => r.ok, () => false)) return other
    throw new Error(`The app did not start.\n${output}`)
  }

  private spawn(command: string) {
    // Its own process group, so stopping it also stops what it started.
    return spawn(command, { cwd: this.root, shell: true, env: plainEnvironment(), detached: process.platform !== 'win32' })
  }

  private kill(child: ChildProcess) {
    if (!child.pid || child.exitCode !== null) return
    try {
      if (process.platform === 'win32') child.kill()
      else process.kill(-child.pid)
    } catch { /* It was already gone. */ }
  }

  stop() {
    if (this.app) this.kill(this.app.process)
  }
}

function freePort() {
  return new Promise<number>((done, fail) => {
    const probe = createServer()
    probe.on('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      probe.close(() => (address && typeof address === 'object' ? done(address.port) : fail(new Error('No free port'))))
    })
  })
}
