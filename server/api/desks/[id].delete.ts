import { closeDesk } from '../../orchestrator/desks'

/** Ends a job and throws its copy away. */
export default defineEventHandler(async (event) => {
  await closeDesk(getRouterParam(event, 'id')!)
  return sendNoContent(event)
})
