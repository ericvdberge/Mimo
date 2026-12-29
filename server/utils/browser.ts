import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { type BrowserContextOptions, type BrowserType, chromium, type LaunchOptions, type Page } from 'playwright-core'
import { z } from 'zod'
import type { VideoData } from '#shared/artifact'
import { mediaDir, share, shareBytes } from './media'

export const Step = z.object({
  do: z.enum(['click', 'hold', 'type', 'press', 'scroll', 'wait']),
  target: z.string().optional().describe('A Playwright selector, such as `role=button[name="Start"]` or `text=Mint`. Needed for click, hold and type.'),
  text: z.string().optional().describe('What to type, or the key to press.'),
  seconds: z.number().min(0).max(8).optional().describe('How long to hold or wait. For scroll, how many screens.'),
  chapter: z.string().optional().describe('Starts a new chapter in the film here. Two to four words.'),
})
export type Step = z.infer<typeof Step>

const SIZE = { width: 1280, height: 800 }

/** Starts a browser, whichever there is on this machine. */
export async function open<T>(start: (browser: BrowserType, way: LaunchOptions) => Promise<T>): Promise<T> {
  const own = useRuntimeConfig().companionBrowser
  const ways: LaunchOptions[] = own ? [{ executablePath: own }] : [{}, { channel: 'chrome' }, { channel: 'msedge' }]
  let problem: unknown
  for (const way of ways) {
    try {
      return await start(chromium, way)
    } catch (error) {
      problem ??= error
    }
  }
  throw problem
}

async function withPage<T>(url: string, options: BrowserContextOptions, use: (page: Page) => Promise<T>) {
  const browser = await open((browser, way) => browser.launch(way))
  try {
    // A dev server may still have to compile something, or reload the first visitor after a change. Get that over with.
    const first = await browser.newPage()
    await first.goto(url)
    await first.waitForTimeout(700)
    await first.context().close()

    const context = await browser.newContext({ viewport: SIZE, ...options })
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    return await use(page)
  } finally {
    await browser.close()
  }
}

/** Films do not show the pointer by themselves, so the page gets one that glides to where things happen. */
async function addPointer(page: Page) {
  await page.evaluate(() => {
    const dot = document.createElement('div')
    dot.id = 'atelier-pointer'
    dot.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgb(43 36 54/.28);box-shadow:0 0 0 2px rgb(255 255 255/.85),0 4px 14px rgb(43 36 54/.25);z-index:2147483647;pointer-events:none;translate:640px 860px;transition:translate .55s cubic-bezier(.3,0,.1,1),scale .16s'
    document.body.append(dot)
  })
}

export async function perform(page: Page, step: Step, filming: boolean) {
  const target = step.target ? page.locator(step.target).first() : null
  if (target && filming) {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (box) {
      await page.evaluate(([x, y]) => { document.getElementById('atelier-pointer')!.style.translate = `${x}px ${y}px` }, [box.x + box.width / 2, box.y + box.height / 2] as const)
      await page.waitForTimeout(620)
    }
  }
  const press = (down: boolean) => filming ? page.evaluate((s) => { document.getElementById('atelier-pointer')!.style.scale = s }, down ? '.7' : '1') : undefined
  switch (step.do) {
    case 'click':
    case 'hold':
      if (!target) throw new Error(`"${step.do}" needs a target`)
      await press(true)
      await target.click({ delay: step.do === 'hold' ? (step.seconds ?? 1) * 1000 : 90 })
      await press(false)
      break
    case 'type':
      if (!target) throw new Error('"type" needs a target')
      await target.click()
      await target.pressSequentially(step.text ?? '', { delay: filming ? 70 : 0 })
      break
    case 'press':
      await page.keyboard.press(step.text ?? 'Enter')
      break
    case 'scroll':
      await page.evaluate(screens => window.scrollBy({ top: innerHeight * screens, behavior: 'smooth' }), step.seconds ?? 0.6)
      break
    case 'wait':
      await page.waitForTimeout((step.seconds ?? 1) * 1000)
      break
  }
  if (filming) await page.waitForTimeout(350)
}

export const settle = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => new Promise<void>(done => setTimeout(done, 250))))

export async function takeScreenshot(url: string, steps: Step[], phone: boolean) {
  const size = phone ? { width: 390, height: 844 } : SIZE
  return withPage(url, { viewport: size, deviceScaleFactor: 2 }, async (page) => {
    await page.goto(url)
    for (const step of steps) await perform(page, step, false)
    await settle(page)
    const picture = await page.screenshot({ type: 'png' })
    // Claude gets a lighter copy to look at.
    const glance = await page.screenshot({ type: 'jpeg', quality: 70, scale: 'css' })
    return { src: await shareBytes(picture, '.png'), glance: glance.toString('base64'), width: size.width * 2, height: size.height * 2 }
  })
}

export async function recordVideo(url: string, steps: Step[]): Promise<{ data: VideoData; seconds: number }> {
  const path = join(mediaDir, `${randomUUID()}.webm`)
  return withPage(url, { recordVideo: { dir: mediaDir, size: SIZE } }, async (page) => {
    const began = Date.now()
    await page.goto(url)
    await settle(page)
    const poster = await shareBytes(await page.screenshot({ type: 'jpeg', quality: 88 }), '.jpg')
    await addPointer(page)
    const lead = (Date.now() - began) / 1000
    const chapters: VideoData['chapters'] = []
    for (const step of steps) {
      if (step.chapter) chapters.push({ at: chapters.length ? (Date.now() - began) / 1000 : 0, label: step.chapter })
      await perform(page, step, true)
    }
    await page.waitForTimeout(900)
    const seconds = (Date.now() - began) / 1000
    const film = page.video()!
    await page.close()
    await film.saveAs(path)
    await film.delete()
    return { data: { sources: [{ src: share(path), type: 'video/webm' }], poster, chapters, start: lead }, seconds }
  })
}
