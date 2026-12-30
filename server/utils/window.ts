import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { BrowserContext, Page } from 'playwright-core'
import { open, perform, settle, type Step } from './browser'

/**
 * A browser window on this machine that you share with Mimo, one per project.
 * You log in there yourself, and Mimo goes on from there. It is not the browser
 * you use every day, so whatever you are logged in to there stays out of reach.
 */
interface SharedWindow { context: BrowserContext; page: Page }

const windows = new Map<string, Promise<SharedWindow>>()
/** Remembers logins, also after the app has stopped. */
const LOGINS = resolve('.data/browser')

async function openWindow(id: string): Promise<SharedWindow> {
  const folder = resolve(LOGINS, id)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  // The size follows the window, as in any browser.
  const context = await open((browser, way) => browser.launchPersistentContext(folder, { ...way, headless: false, viewport: null, args: ['--hide-crash-restore-bubble'] }))
  context.on('close', () => windows.delete(id))

  // Chrome drops the cookies of a visit when it closes. Many test environments keep your login in one.
  const kept = resolve(folder, 'visit.json')
  try {
    await context.addCookies(JSON.parse(readFileSync(kept, 'utf8')))
  } catch { /* There are none yet. */ }
  const keep = async () => {
    const cookies = await context.cookies().catch(() => null)
    if (!cookies) return
    writeFileSync(kept, JSON.stringify(cookies.filter(cookie => cookie.expires === -1)), { mode: 0o600 })
    chmodSync(kept, 0o600)
  }
  const follow = (page: Page) => {
    page.setDefaultTimeout(5000)
    page.on('load', () => void keep())
  }
  context.pages().forEach(follow)
  context.on('page', follow)
  return { context, page: context.pages()[0] ?? await context.newPage() }
}

/** The page Mimo works in. You may have closed it in the meantime, or the whole window. */
async function pageIn(id: string) {
  if (!windows.has(id)) windows.set(id, openWindow(id).catch((error) => { windows.delete(id); throw error }))
  const shared = await windows.get(id)!
  if (shared.page.isClosed()) shared.page = shared.context.pages().at(-1) ?? await shared.context.newPage()
  return shared
}

export const isWindowOpen = (id: string) => windows.has(id)

export interface View {
  /** Where the window is now, such as `test.example.com`. Empty for a blank page. */
  host: string
  title: string
  /** What is on the page, and a picture of it. Missing when it is not for Mimo to see. */
  page?: { address: string; content: string; glance: Buffer; picture: () => Promise<{ bytes: Buffer; width: number; height: number }> }
  /** Why it is not. */
  hidden?: 'elsewhere' | 'password'
  /** What went wrong halfway through the steps. */
  problem?: string
}

const hostOf = (address: string) => {
  const { protocol, host } = new URL(address)
  return protocol === 'http:' || protocol === 'https:' ? host : ''
}

const PASSWORD = 'input[type=password], input[autocomplete*=password]'
const hasPassword = async (page: Page) => {
  const filled = await Promise.all(page.frames().map(frame => frame.locator(PASSWORD).evaluateAll(fields => fields.some(field => (field as HTMLInputElement).value)).catch(() => false)))
  return filled.includes(true)
}

/** About how much of a page Claude gets to read at once. */
const LONGEST = 30_000

/**
 * Goes somewhere in the shared window and does things there. `may` says on which
 * sites. A page can send you on to another one at any moment, such as to log in,
 * so that is checked before every step and before looking.
 */
export async function useWindow(id: string, { address, steps, may, own, signal }: {
  address?: string
  steps: Step[]
  may: (host: string) => boolean
  /** Whether it is the project's own app. Only there Mimo can fill in a password. */
  own: (host: string) => boolean
  signal: AbortSignal
}): Promise<View> {
  const shared = await pageIn(id)
  // A link can open a tab of its own. Mimo goes along.
  const goAlong = (popup: Page) => { shared.page = popup }
  let problem: string | undefined
  if (address) await shared.page.goto(address, { waitUntil: 'load', timeout: 30_000 })
  for (const [index, step] of steps.entries()) {
    const { page } = shared
    if (signal.aborted || !may(hostOf(page.url()))) break
    page.once('popup', goAlong)
    try {
      if (step.do === 'type' && !own(hostOf(page.url())) && await page.locator(step.target ?? '').first().evaluate((field, password) => field.matches(password), PASSWORD)) {
        throw new Error('That is a password. Only they fill those in, in the window itself.')
      }
      await perform(page, step, false)
      // Whatever it set off should be there before the next step.
      await page.waitForLoadState('load', { timeout: 10_000 }).catch(() => {})
    } catch (error) {
      problem = `Step ${index + 1} (${step.do} ${step.target ?? step.text ?? ''}) did not work, so the steps after it were not done. ${error instanceof Error ? error.message : error}`
      break
    } finally {
      page.off('popup', goAlong)
    }
  }

  const { page } = shared
  await page.bringToFront()
  await page.waitForLoadState('load', { timeout: 10_000 }).catch(() => {})
  await settle(page).catch(() => page.waitForLoadState())
  const host = hostOf(page.url())
  const view = { host, title: await page.title(), problem }
  if (!may(host)) return { ...view, hidden: 'elsewhere' }
  // The description of a page has whatever is filled in, readable.
  if (!own(host) && await hasPassword(page)) return { ...view, hidden: 'password' }
  const content = await page.locator('body').ariaSnapshot()
  return {
    ...view,
    page: {
      address: page.url(),
      content: content.length > LONGEST ? `${content.slice(0, LONGEST)}\n… and more.` : content,
      glance: await page.screenshot({ type: 'jpeg', quality: 70, scale: 'css' }),
      async picture() {
        const [width, height] = await page.evaluate(() => [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio] as const)
        return { bytes: await page.screenshot({ type: 'png' }), width: Math.round(width), height: Math.round(height) }
      },
    },
  }
}

/** Closes the window of something that is over, and forgets its logins. */
export async function closeWindow(id: string) {
  await windows.get(id)?.then(({ context }) => context.close()).catch(() => {})
  rmSync(join(LOGINS, id), { recursive: true, force: true })
}

export async function closeWindows() {
  await Promise.allSettled([...windows.values()].map(async shared => (await shared).context.close()))
}
