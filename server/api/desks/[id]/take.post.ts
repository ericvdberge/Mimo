import { takeWork } from '../../../orchestrator/desks'

/** Puts the work of a job in their own folder. */
export default defineEventHandler(event => takeWork(getRouterParam(event, 'id')!))
