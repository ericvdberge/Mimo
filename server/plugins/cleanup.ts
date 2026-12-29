/** Leaves nothing running or lying around once the app stops. */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('close', async () => {
    stopTurns()
    stopProjects()
    await closeWindows()
    await clearMedia()
  })
  process.once('exit', stopProjects)
})
