import { forgetProject } from '../../lib/projects'

/** Takes a project off the list. Nothing in its folder changes. */
export default defineEventHandler((event) => {
  forgetProject(getRouterParam(event, 'id') ?? '')
  return null
})
