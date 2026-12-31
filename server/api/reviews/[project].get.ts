import { findPlace } from '../../orchestrator/desks'

/** The review someone was working on in this project, or null. */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'project')!
  const project = findPlace(id)
  if (!project) throw createError({ statusCode: 404, statusMessage: 'That project is not open' })
  setResponseHeader(event, 'cache-control', 'no-store')
  // An empty answer would arrive as nothing at all.
  return { saved: lastWalk(project, id) }
})
