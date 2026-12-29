/** Forgets a review that was thrown away on the page. */
export default defineEventHandler((event) => {
  const id = getRouterParam(event, 'project')!
  const { walk } = getQuery(event)
  if (findProject(id) && typeof walk === 'string') dropReview(id, walk)
  return sendNoContent(event)
})
