import { VOICE } from '~/config/voice'
import type { Listen } from '~/services/companion/types'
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

/** Opens the microphone and hands over what comes in, piece by piece. */
async function openMicrophone(onPiece: (piece: Int16Array) => void) {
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

/** Streams the microphone to the recognizer on this machine and yields the words as they become clear. */
export const listen: Listen = async function* (signal) {
  const heard: { text: string; final: boolean }[] = []
  let problem: unknown
  let wake = () => {}
  const tell = () => wake()

  const url = new URL('/api/voice/listen', location.href)
  url.protocol = url.protocol.replace('http', 'ws')
  const socket = new WebSocket(url)
  socket.binaryType = 'arraybuffer'
  socket.onmessage = ({ data }) => { heard.push(JSON.parse(data)); tell() }
  socket.onclose = () => { problem ??= new Error('The recognizer hung up'); tell() }

  // Words spoken while the socket is still opening are kept, not lost.
  const early: Int16Array[] = []
  socket.onopen = () => early.splice(0).forEach(piece => socket.send(piece))

  let level = 0
  const closing = openMicrophone((piece) => {
    level = loudness(piece)
    if (socket.readyState === WebSocket.OPEN) socket.send(piece)
    else if (socket.readyState === WebSocket.CONNECTING) early.push(piece)
  })
  closing.catch((error) => { problem = error; tell() })
  levels.heard = () => level
  signal.addEventListener('abort', tell)

  try {
    while (!signal.aborted) {
      const next = heard.shift()
      if (next) {
        yield next.text
        if (next.final) return
      }
      else if (problem) throw problem
      else await new Promise<void>((resolve) => { wake = resolve })
    }
  } finally {
    signal.removeEventListener('abort', tell)
    mute('heard')
    socket.onclose = null
    socket.close()
    closing.then(close => close(), () => {})
  }
}
