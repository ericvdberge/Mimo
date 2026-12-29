import type { Ears, Heard } from '#shared/companion'
import { VOICE } from '#shared/voice'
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

/** How loud you are close to each microphone, by its name. Another one, or another spot, makes that very different. */
const CLOSE = 'mimo-close'
const closeTo = (): Record<string, number> => JSON.parse(localStorage.getItem(CLOSE) ?? '{}')

/** Opens the microphone and hands over what comes in, piece by piece. Resolves with its name and a way to close it. */
async function openMicrophone(onPiece: (piece: Int16Array) => void, onLost: () => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    // Without gain control. It turns up whatever there is while you are quiet, until the television is as loud as you.
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  }).catch((error) => { throw new MicrophoneError(String(error)) })
  const { context, source } = tap(stream)
  const close = () => {
    stream.getTracks().forEach(track => track.stop())
    if (context.state !== 'closed') void context.close()
  }
  try {
    await context.audioWorklet.addModule('/capture.js')
    const capture = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 })
    capture.port.onmessage = ({ data }: MessageEvent<Int16Array>) => onPiece(data)
    source.connect(capture)
    // Unplugged, or taken away by the browser.
    stream.getTracks().forEach((track) => { track.onended = onLost })
  } catch (error) {
    close()
    throw error
  }
  return { name: stream.getAudioTracks()[0]!.label, close }
}

/** How loud a piece is for showing, 0 to 1. What is too soft to be you does not show, so you can see that Mimo leaves it alone. */
function loudness(piece: Int16Array, close = -28) {
  let sum = 0
  for (const sample of piece) sum += (sample / 32768) ** 2
  const decibels = 10 * Math.log10(sum / piece.length + 1e-12)
  return Math.min(1, Math.max(0, (decibels - close) / 12 + 1))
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

    let line: WebSocket | undefined
    let close: number | undefined
    let over = false

    // Words spoken while the socket is still opening are kept, not lost.
    const early: Int16Array[] = []
    let level = 0
    const opening = openMicrophone((piece) => {
      level = loudness(piece, close)
      if (line?.readyState === WebSocket.OPEN) line.send(piece)
      else if (!line || line.readyState === WebSocket.CONNECTING) early.push(piece)
    }, () => fail(new Error('The microphone went away')))
    opening.then(({ name }) => {
      if (over) return
      close = closeTo()[name]
      if (close === undefined) heard.push({ text: '', final: false, voice: 'unknown' })
      const url = new URL('/api/voice/listen', location.href)
      url.protocol = url.protocol.replace('http', 'ws')
      if (close !== undefined) url.searchParams.set('close', String(close))
      line = socket = new WebSocket(url)
      line.binaryType = 'arraybuffer'
      line.onopen = () => early.splice(0).forEach(piece => line!.send(piece))
      line.onmessage = ({ data }) => {
        const news: Heard = JSON.parse(data)
        if (news.close !== undefined) {
          close = news.close
          localStorage.setItem(CLOSE, JSON.stringify({ ...closeTo(), [name]: close }))
        }
        heard.push(news)
        tell()
      }
      line.onclose = () => fail(new Error('The recognizer hung up'))
      tell()
    }).catch(fail)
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
      over = true
      if (line) line.onclose = null
      line?.close()
      opening.then(microphone => microphone.close(), () => {})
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
    forget: () => localStorage.removeItem(CLOSE),
  }
}
