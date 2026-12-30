import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Nuxt finds files without their extension, and knows what `#shared` is. For the tests Node has to as well.
registerHooks({
  resolve(name, context, next) {
    const own = name.startsWith('#shared/') ? new URL(`../shared/${name.slice(8)}.ts`, import.meta.url)
      : name.startsWith('.') && context.parentURL && !context.parentURL.includes('/node_modules/') ? new URL(`${name}.ts`, context.parentURL) : null
    return next(own && existsSync(fileURLToPath(own)) ? own.href : name, context)
  },
})
