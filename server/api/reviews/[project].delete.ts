import { findPlace } from '../../orchestrator/desks'

/** Forgets a review that was thrown away on the page. */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'project')!
  const { walk } = getQuery(event)
  if (findPlace(id) && typeof walk === 'string') dropReview(id, walk)
  return sendNoContent(event)
})
