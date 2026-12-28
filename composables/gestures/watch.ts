import type { Told } from './hands.worker'
import type { SeenHand } from './reading'

export class CameraError extends Error {}

/** Starts the recognizer on the graphics card, or without it on machines where that does not work. */
async function startRecognizer() {
  for (const delegate of ['GPU', 'CPU'] as const) {
    const worker = new Worker(new URL('./hands.worker.ts', import.meta.url), { type: 'module' })
    const told = await new Promise<Told>((resolve) => {
      worker.onmessage = ({ data }) => resolve(data)
      worker.onerror = ({ message }) => resolve({ failed: message })
      worker.postMessage({ delegate })
    })
    if ('ready' in told) return worker
    worker.terminate()
    if ('failed' in told) console.warn(`Hands cannot be recognized with the ${delegate}:`, told.failed)
  }
  throw new Error('The recognizer did not start')
}

export interface Eyes {
  /** What the camera sees, for showing. */
  stream: MediaStream
  close: () => void
}

/** Opens the camera and tells which hands are in every picture. The pictures go no further than a worker of this page. */
export async function openEyes(onHands: (hands: SeenHand[], aspect: number) => void, onLost: (error: Error) => void, signal: AbortSignal): Promise<Eyes> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
  }).catch((error) => { throw new CameraError(String(error)) })
  let worker: Worker | undefined
  const close = () => {
    stream.getTracks().forEach(track => track.stop())
    worker?.terminate()
  }
  signal.addEventListener('abort', close, { once: true })

  try {
    const video = Object.assign(document.createElement('video'), { srcObject: stream, muted: true, playsInline: true })
    const [started] = await Promise.all([startRecognizer(), video.play()])
    worker = started
    if (signal.aborted) throw signal.reason

    let idle = true
    const look = async () => {
      if (signal.aborted) return
      video.requestVideoFrameCallback(look)
      // It is still busy with the last one. A newer picture is on its way.
      if (!idle) return
      idle = false
      const picture = await createImageBitmap(video).catch(() => null)
      if (picture) started.postMessage({ picture, at: performance.now() }, [picture])
      else idle = true
    }
    started.onmessage = ({ data }: MessageEvent<Told>) => {
      idle = true
      if ('hands' in data) onHands(data.hands, video.videoWidth / video.videoHeight)
      else if ('failed' in data) onLost(new Error(data.failed))
    }
    started.onerror = ({ message }) => onLost(new Error(message))
    // Unplugged, or taken away by the browser.
    stream.getTracks().forEach((track) => { track.onended = () => onLost(new CameraError('The camera went away')) })
    video.requestVideoFrameCallback(look)
  } catch (error) {
    close()
    throw error
  }
  return { stream, close }
}
