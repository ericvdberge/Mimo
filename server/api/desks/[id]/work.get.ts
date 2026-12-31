import { lookAt } from '../../../orchestrator/desks'

/** What a job changed that is not in their own folder yet. */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  return lookAt(getRouterParam(event, 'id')!)
})
