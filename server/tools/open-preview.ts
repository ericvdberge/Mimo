import { defineTool, Path, Title } from './tool'

export const openPreview = defineTool({
  name: 'open_preview',
  description: 'Hands over the running app itself, so they can try it.',
  doing: { en: 'Getting the app ready', nl: 'De app klaarzetten' },
  input: { title: Title, path: Path },
  async run({ title, path }, { project, present, log }) {
    const url = new URL(path, await project.url())
    present({ type: 'live-preview', title, detail: project.name, data: { src: url.href, label: url.host + (path === '/' ? '' : path) } })
    log({ en: 'Opened the app', nl: 'App geopend' })
    return 'The app is in their hands.'
  },
})
