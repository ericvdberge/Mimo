import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

/** The model that recognizes hands. It runs in the browser, so this only hands it over. `npm run setup` downloads it. */
export const handModel = resolve('.gestures/hands.task')

export const gesturesInstalled = () => existsSync(handModel)
