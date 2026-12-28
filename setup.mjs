// Gets everything ready that npm does not bring: the voice, the model that
// recognizes your hands, a browser for screenshots and films, and a small
// project to try things on.
// Run `npm run setup`, or one part of it: `npm run setup voice`.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const root = import.meta.dirname
const MODELS = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'

const VOICE = [
  {
    name: 'vad.onnx',
    what: 'voice detection',
    url: `${MODELS}/asr-models/silero_vad.onnx`,
    sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6',
  },
  {
    name: 'asr',
    what: 'speech recognition, 465 MB',
    url: `${MODELS}/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`,
    sha256: '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d',
    folder: 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
  },
  {
    name: 'tts',
    what: 'Mimo’s voice, 122 MB',
    url: `${MODELS}/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`,
    sha256: '82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427',
    folder: 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11',
  },
]

const GESTURES = [
  {
    name: 'hands.task',
    what: 'hand recognition, 8 MB',
    url: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
    sha256: '97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482',
  },
]

function run(command, args, cwd = root) {
  const { status } = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' })
  if (status !== 0) throw new Error(`\`${command} ${args.join(' ')}\` did not finish`)
}

async function sha256(path) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function download(files, folder) {
  mkdirSync(folder, { recursive: true })
  for (const file of files) {
    const target = join(folder, file.name)
    if (existsSync(target)) {
      console.log(`✓ ${file.what} is already here`)
      continue
    }
    console.log(`↓ ${file.what}`)
    const download = join(folder, `${file.name}.download`)
    const response = await fetch(file.url)
    if (!response.ok) throw new Error(`${file.url} answered with ${response.status}`)
    await pipeline(Readable.fromWeb(response.body), createWriteStream(download))
    if (await sha256(download) !== file.sha256) {
      rmSync(download)
      throw new Error(`The download of ${file.what} is not the file that was expected, so it was removed`)
    }
    if (file.folder) {
      run('tar', ['-xjf', `${file.name}.download`], folder)
      rmSync(download)
      renameSync(join(folder, file.folder), target)
    }
    else renameSync(download, target)
  }
}

const steps = {
  voice: () => download(VOICE, join(root, '.voice')),

  gestures: () => download(GESTURES, join(root, '.gestures')),

  browser() {
    run('npx', ['playwright-core', 'install', 'chromium'])
  },

  playground() {
    const target = join(root, '.playground')
    if (existsSync(target)) {
      console.log('✓ The practice project is already in .playground. Remove that folder to start over.')
      return
    }
    cpSync(join(root, 'playground'), target, { recursive: true })
    renameSync(join(target, 'gitignore'), join(target, '.gitignore'))
    run('npm', ['install', '--no-fund', '--no-audit'], target)
    run('git', ['init', '--quiet', '--initial-branch=main'], target)
    run('git', ['add', '--all'], target)
    run('git', ['-c', 'user.name=atelier', '-c', 'user.email=atelier@localhost', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--message', 'Start'], target)
  },
}

const chosen = process.argv.slice(2)
for (const name of chosen.length ? chosen : Object.keys(steps)) {
  if (!steps[name]) throw new Error(`There is no step called ${name}. Choose from ${Object.keys(steps).join(', ')}.`)
  await steps[name]()
}
console.log('\nReady. Put NUXT_COMPANION=claude in .env to connect Claude, then run `npm run dev`.')
