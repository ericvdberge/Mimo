/** Stops a turn. Only leaving the page does not. */
export default defineEventHandler((event) => {
  stopTurn(getRouterParam(event, 'id')!)
  return sendNoContent(event)
})
