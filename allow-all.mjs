// Lets Mimo do everything without asking, from now on: `npm run allow-all`.
// `npm run allow-all off` has it ask again. It is one line in `.env`.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [choice = 'on'] = process.argv.slice(2)
if (!['on', 'off'].includes(choice)) throw new Error('Use `npm run allow-all`, or `npm run allow-all off`.')

const env = join(process.cwd(), '.env')
if (!existsSync(env)) copyFileSync(join(import.meta.dirname, '.env.example'), env)

const line = `NUXT_COMPANION_ALLOW=${choice === 'on' ? 'everything' : ''}`
const setting = /^[ \t]*(?:export[ \t]+)?NUXT_COMPANION_ALLOW[ \t]*=.*$/gm
const text = readFileSync(env, 'utf8')
writeFileSync(env, text.match(setting) ? text.replace(setting, line) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`)

console.log(choice === 'on'
  ? 'Mimo no longer asks before it runs a command or works on a site. Start Mimo again to use this.\nTo have it ask again: `npm run allow-all off`.'
  : 'Mimo asks again before it does more than look. Start Mimo again to use this.')
