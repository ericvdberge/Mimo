import { z } from 'zod'
import { recordVideo as film, Step } from '../utils/browser'
import { defineTool, Path, Title } from './tool'

export const recordVideo = defineTool({
  name: 'record_video',
  description: 'Films the app while you use it, and hands over the film. Take a screenshot first if you do not know what is on the page. Keep it under twenty seconds, and give each part a chapter.',
  doing: { en: 'Filming', nl: 'Filmen' },
  input: {
    title: Title,
    path: Path,
    steps: z.array(Step).min(1).max(16),
  },
  async run({ title, path, steps }, { project, present, log }) {
    const url = new URL(path, await project.url()).href
    const { data, seconds } = await film(url, steps)
    present({ type: 'video', title, detail: project.name, data })
    log({ en: 'Filmed the app', nl: 'App gefilmd' }, `${Math.round(seconds)} s`)
    return `The film is in their hands. It runs ${Math.round(seconds)} seconds.`
  },
})
