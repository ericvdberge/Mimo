/** Picks up a turn again after a reload: what matters of it so far, and then the rest. */
export default defineEventHandler(event => streamTurn(event, getRouterParam(event, 'id')!))
