import { GestureRecognizer } from '@mediapipe/tasks-vision'
// Puts itself on `self`, where the recognizer looks for it. Left to load this file by itself, it fails in development.
import '@mediapipe/tasks-vision/vision_wasm_module_internal.js'
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import type { SeenHand } from './reading.ts'

/** Finds hands in pictures, away from the page, so Mimo keeps moving smoothly. Started and fed by `watch.ts`. */
export type Told = { ready: true } | { hands: SeenHand[] } | { failed: string }

const tell = (told: Told) => self.postMessage(told)

let recognizer: GestureRecognizer | undefined

self.onmessage = async ({ data }: MessageEvent<{ delegate: 'GPU' | 'CPU' } | { picture: ImageBitmap; at: number }>) => {
  try {
    if ('delegate' in data) {
      recognizer = await GestureRecognizer.createFromOptions(
        { wasmLoaderPath: '', wasmBinaryPath: binary },
        {
          baseOptions: { modelAssetPath: new URL('/api/gestures', self.location.origin).href, delegate: data.delegate },
          canvas: new OffscreenCanvas(1, 1),
          runningMode: 'VIDEO',
          numHands: 2,
        },
      )
      return tell({ ready: true })
    }
    const seen = recognizer!.recognizeForVideo(data.picture, data.at)
    data.picture.close()
    tell({
      hands: seen.landmarks.map((spots, i) => ({
        gesture: seen.gestures[i]?.[0]?.categoryName ?? 'None',
        spots,
        joints: seen.worldLandmarks[i]!,
      })),
    })
  } catch (error) {
    tell({ failed: String(error) })
  }
}
