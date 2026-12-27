import type { CompanionStatus } from '~/services/companion/types'
import { listProjects } from '../../lib/projects'
import { voiceInstalled, warmUp } from '../../lib/voice'

/** Tells the page what it can count on, and gets the voice ready while someone looks around. */
export default defineEventHandler((): CompanionStatus => {
  const voice = voiceInstalled()
  if (voice) void warmUp().catch(console.error)
  const { companion, companionProject } = useRuntimeConfig()
  if (companion !== 'claude') return { companion: 'demo', projects: [], voice }
  const projects = listProjects()
  if (companionProject && !projects.some(project => project.fixed)) console.warn(`The project folder ${companionProject} does not exist. Check NUXT_COMPANION_PROJECT.`)
  return { companion: 'claude', projects, voice }
})
