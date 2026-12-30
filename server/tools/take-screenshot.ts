import { z } from 'zod'
import { Step, takeScreenshot as capture } from '../utils/browser'
import { defineTool, Path, Show, Title } from './tool'

export const takeScreenshot = defineTool({
  name: 'take_screenshot',
  description: 'Takes a picture of the running app, hands it over, and lets you see it too.',
  doing: { en: 'Looking at the app', nl: 'Naar de app kijken' },
  input: {
    title: Title,
    alt: z.string().describe('What the picture shows, for someone who cannot see it.'),
    path: Path,
    steps: z.array(Step).default([]).describe('Things to do in the app before taking the picture.'),
    phone: z.boolean().default(false).describe('Use a phone-sized screen.'),
    show: Show,
  },
  async run({ title, alt, path, steps, phone, show }, { project, present, log }) {
    const url = new URL(path, await project.url()).href
    const { glance, ...picture } = await capture(url, steps, phone)
    if (show) {
      present({ type: 'screenshot', title, detail: project.name, data: { alt, ...picture } })
      log({ en: 'Took a screenshot', nl: 'Screenshot gemaakt' })
    }
    return { content: [{ type: 'image', data: glance, mimeType: 'image/jpeg' }] }
  },
})
