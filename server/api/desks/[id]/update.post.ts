import { bringUpToDate } from '../../../orchestrator/desks'

/** Brings what changed in their own folder to the copy of a job. */
export default defineEventHandler(event => bringUpToDate(getRouterParam(event, 'id')!))
