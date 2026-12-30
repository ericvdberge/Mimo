import { z } from 'zod'
import { openReading, readOn } from '../utils/walks'
import { defineTool } from './tool'

export const readChanges = defineTool({
  name: 'read_changes',
  description: 'Reads the changes you opened, page by page. Call it until it says that was everything.',
  doing: { en: 'Reading all the changes', nl: 'Alle wijzigingen lezen' },
  input: {
    file: z.string().optional().describe('Go to this file instead of on to the next page.'),
    from: z.number().int().min(1).default(1).describe('Together with file: the line to start at.'),
  },
  run: async ({ file, from }, { project }) => readOn(openReading(project), file, from),
})
