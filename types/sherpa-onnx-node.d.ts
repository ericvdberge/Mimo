/** The parts of the speech runtime this app uses. The package ships no types of its own. */
declare module 'sherpa-onnx-node' {
  interface Audio { samples: Float32Array; sampleRate: number }
  interface OfflineStream { acceptWaveform: (audio: Audio) => void }

  const sherpa: {
    OfflineRecognizer: {
      createAsync: (config: object) => Promise<{
        createStream: () => OfflineStream
        decodeAsync: (stream: OfflineStream) => Promise<{ text: string }>
      }>
    }
    OfflineTts: {
      createAsync: (config: object) => Promise<{
        generateAsync: (request: object) => Promise<Audio>
      }>
    }
    Vad: new (config: object, bufferSeconds: number) => {
      acceptWaveform: (samples: Float32Array) => void
      isDetected: () => boolean
      isEmpty: () => boolean
      pop: () => void
      reset: () => void
    }
  }
  export default sherpa
}
