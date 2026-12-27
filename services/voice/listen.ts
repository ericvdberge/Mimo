import { VOICE } from '~/config/voice'
import type { Ears, Heard } from '~/services/companion/types'
import { levels, mute } from './levels'

export class MicrophoneError extends Error {}

/** Browsers resample best themselves, but Firefox refuses to mix rates. Then the worklet does it. */
function tap(stream: MediaStream) {
  for (const options of [{ sampleRate: VOICE.sampleRate }, {}]) {
    const context = new AudioContext(options)
    try {
      return { context, source: context.createMediaStreamSource(stream) }
    } catch {
      void context.close()
    }
  }
  stream.getTracks().forEach(track => track.stop())
  throw new MicrophoneError('This browser cannot read the microphone')
}

/** Opens the microphone and hands over what comes in, piece by piece. Resolves with a way to close it. */
async function openMicrophone(onPiece: (piece: Int16Array) => void, onLost: () => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  }).catch((error) => { throw new MicrophoneError(String(error)) })
  const { context, source } = tap(stream)
  const close = () => {
    stream.getTracks().forEach(track => track.stop())
    if (context.state !== 'closed') void context.close()
  }
  try {
    await context.audioWorklet.addModule('/voice/capture.js')
    const capture = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 })
    capture.port.onmessage = ({ data }: MessageEvent<Int16Array>) => onPiece(data)
    source.connect(capture)
    // Unplugged, or taken away by the browser.
    stream.getTracks().forEach((track) => { track.onended = onLost })
  } catch (error) {
    close()
    throw error
  }
  return close
}

function loudness(piece: Int16Array) {
  let sum = 0
  for (const sample of piece) sum += (sample / 32768) ** 2
  return Math.min(1, Math.sqrt(sum / piece.length) * 7)
}

/** How often in a row it may fail to pick up again before it gives up. */
const TRIES = 5

/** The microphone, understood by the recognizer on this machine. Stays open from one message to the next. */
export function createEars(): Ears {
  let socket: WebSocket | null = null

  /** One connection, for as long as it holds. */
  async function* connection(signal: AbortSignal): AsyncGenerator<Heard> {
    const heard: Heard[] = []
    let problem: unknown
    let wake = () => {}
    const tell = () => wake()
    const fail = (error: unknown) => { problem ??= error; tell() }

    const url = new URL('/api/voice/listen', location.href)
    url.protocol = url.protocol.replace('http', 'ws')
    const line = (socket = new WebSocket(url))
    line.binaryType = 'arraybuffer'
    line.onmessage = ({ data }) => { heard.push(JSON.parse(data)); tell() }
    line.onclose = () => fail(new Error('The recognizer hung up'))

    // Words spoken while the socket is still opening are kept, not lost.
    const early: Int16Array[] = []
    line.onopen = () => early.splice(0).forEach(piece => line.send(piece))

    let level = 0
    const closing = openMicrophone((piece) => {
      level = loudness(piece)
      if (line.readyState === WebSocket.OPEN) line.send(piece)
      else if (line.readyState === WebSocket.CONNECTING) early.push(piece)
    }, () => fail(new Error('The microphone went away')))
    closing.catch(fail)
    levels.heard = () => level
    signal.addEventListener('abort', tell)

    try {
      while (!signal.aborted) {
        const next = heard.shift()
        if (next) yield next
        else if (problem) throw problem
        else await new Promise<void>((resolve) => { wake = resolve })
      }
    } finally {
      signal.removeEventListener('abort', tell)
      mute('heard')
      line.onclose = null
      line.close()
      closing.then(close => close(), () => {})
    }
  }

  return {
    async* hear(signal) {
      for (let misses = 0; !signal.aborted;) {
        const began = performance.now()
        try {
          yield* connection(signal)
        } catch (error) {
          // It worked for a while, so this is a new problem and not the same one again.
          if (performance.now() - began > 10_000) misses = 0
          if (error instanceof MicrophoneError || ++misses > TRIES) throw error
          console.warn('Mimo stopped hearing and tries again:', error)
          // The rest of what was being said is lost.
          yield { text: '', final: true }
          await new Promise(resolve => setTimeout(resolve, misses * 1000))
        }
      }
    },
    finish: () => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(new Uint8Array())
    },
  }
}
