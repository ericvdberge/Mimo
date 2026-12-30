import { hasDesks } from '../../orchestrator/desks'

/** Takes a project off the list. Nothing in its folder changes. */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'id') ?? ''
  if (hasDesks(id)) throw createError({ statusCode: 409, statusMessage: 'There are still jobs in this project' })
  // Only for a project it knows, because the id becomes the name of a file.
  if (findProject(id)) dropReview(id)
  forgetProject(id)
  return null
})
