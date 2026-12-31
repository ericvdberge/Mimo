import { stopDesks } from '../orchestrator/desks'

/** Leaves nothing running or lying around once the app stops. */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('close', async () => {
    stopTurns()
    stopProjects()
    stopDesks()
    await closeWindows()
    await clearMedia()
  })
  process.once('exit', stopProjects)
  process.once('exit', stopDesks)
})
