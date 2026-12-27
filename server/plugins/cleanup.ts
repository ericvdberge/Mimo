import { clearMedia } from '../lib/media'
import { stopProjects } from '../lib/projects'

/** Leaves nothing running or lying around once the app stops. */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('close', async () => {
    stopProjects()
    await clearMedia()
  })
  process.once('exit', stopProjects)
})
