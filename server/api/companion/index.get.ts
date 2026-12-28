import type { CompanionStatus } from '#shared/companion'

/** Tells the page what it can count on, and gets the voice ready while someone looks around. */
export default defineEventHandler((): CompanionStatus => {
  const voice = voiceInstalled()
  if (voice) void warmUp().catch(console.error)
  const { companion, companionProject } = useRuntimeConfig()
  const gestures = gesturesInstalled()
  if (companion !== 'claude') return { companion: 'demo', projects: [], voice, gestures }
  const projects = listProjects()
  if (companionProject && !projects.some(project => project.fixed)) console.warn(`The project folder ${companionProject} does not exist. Check NUXT_COMPANION_PROJECT.`)
  return { companion: 'claude', projects, voice, gestures }
})
