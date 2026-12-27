import { clearMedia } from '../lib/media'
import { stopProject } from '../lib/project'

/** Leaves nothing running or lying around once the app stops. */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('close', async () => {
    stopProject()
    await clearMedia()
  })
  process.once('exit', stopProject)
})
