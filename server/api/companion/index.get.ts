import { existsSync } from 'node:fs'
import type { CompanionStatus } from '~/services/companion/types'
import { useProject } from '../../lib/project'
import { voiceInstalled, warmUp } from '../../lib/voice'

/** Tells the page what it can count on, and gets the voice ready while someone looks around. */
export default defineEventHandler((): CompanionStatus => {
  const voice = voiceInstalled()
  if (voice) void warmUp().catch(console.error)
  if (useRuntimeConfig().companion !== 'claude') return { companion: 'demo', voice }
  const project = useProject()
  if (!existsSync(project.root)) {
    console.warn(`The project folder ${project.root} does not exist. Run \`npm run setup\`, or set NUXT_COMPANION_PROJECT.`)
    return { companion: 'demo', voice }
  }
  return { companion: 'claude', project: project.name, voice }
})
