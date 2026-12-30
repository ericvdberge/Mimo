import { z } from 'zod'
import { defineTool, Title } from './tool'

export const showChanges = defineTool({
  name: 'show_changes',
  description: 'Hands over a diff of everything in the project that is not committed yet.',
  doing: { en: 'Collecting the changes', nl: 'De wijzigingen verzamelen' },
  input: {
    title: Title,
    message: z.string().max(80).describe('What the change does, in one short line.'),
    files: z.array(z.string()).optional().describe('Limit the diff to these files.'),
  },
  async run({ title, message, files }, { project, present, log }) {
    const { branch, patch } = await project.changes(files)
    if (!patch) return 'There are no uncommitted changes, so nothing was shown.'
    present({ type: 'git-diff', title, detail: branch, data: { branch, message, patch } })
    log({ en: 'Showed the changes', nl: 'Wijzigingen laten zien' })
    return 'The diff is in their hands.'
  },
})
