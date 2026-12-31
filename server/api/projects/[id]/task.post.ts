import { z } from 'zod'
import { isMarkdown, setTask } from '#shared/diff'
import { findPlace } from '../../../orchestrator/desks'

const Body = z.object({
  path: z.string().max(4096).refine(isMarkdown),
  line: z.number().int().min(1),
  done: z.boolean(),
  /** The files in the diff, or the part of a review it was in. */
  files: z.array(z.string()),
  part: z.object({ walk: z.string(), id: z.number().int() }).optional(),
})

/** Ticks a task in a markdown file in the folder. Returns the changes they were looking at, as they are now. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { path, line, done, files, part } = await readValidatedBody(event, Body.parse)
  const project = findPlace(id)
  const walk = project && part && walkIn(project, id, part.walk)
  if (!project || (part && !walk)) throw createError({ statusCode: 404, statusMessage: 'No such file' })
  if (walk && !await isLive(walk)) throw createError({ statusCode: 409, statusMessage: 'The folder holds something else' })
  try {
    project.editLine(path, line, text => setTask(text, done))
  } catch {
    throw createError({ statusCode: 409, statusMessage: 'The file is different by now' })
  }
  return {
    parts: walk && part ? await refresh(walk, part.id) : undefined,
    changes: walk ? undefined : await project.changes(files),
  }
})
