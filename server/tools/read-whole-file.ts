import { z } from 'zod'
import { openReading, readFileIn } from '../utils/walks'
import { defineTool } from './tool'

export const readWholeFile = defineTool({
  name: 'read_whole_file',
  description: 'Reads a file as it is after the changes you opened. Only needed when those are not in the project folder.',
  doing: { en: 'Reading on in a file', nl: 'Verder lezen in een bestand' },
  input: {
    file: z.string(),
    from: z.number().int().min(1).default(1),
  },
  run: async ({ file, from }, { project, walk }) => readFileIn(walk ?? openReading(project), project, file, from),
})
