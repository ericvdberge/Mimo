import { VOICE } from '~/config/voice'
import { levels, mute } from './levels'

/** Mimo's voice. One sentence at a time; a new one waits for the last to finish. */
export class Speaker {
  private context: AudioContext | null = null
  private queue: Promise<void> = Promise.resolve()
  /** Sentences are made one after another, so the first one is ready as soon as it can be. */
  private making: Promise<unknown> = Promise.resolve()
  private turn = new AbortController()

  /** Browsers only allow sound after a click or key press, so call this from one. */
  prime() {
    this.context ??= new AudioContext()
    if (this.context.state === 'suspended') void this.context.resume()
  }

  /** Whether the browser lets this page use sound yet. */
  async unlocked() {
    this.prime()
    // Without permission, resuming never finishes.
    await Promise.race([this.context!.resume(), new Promise(resolve => setTimeout(resolve, 200))])
    return this.context!.state === 'running'
  }

  /** Resolves when everything said so far has been heard. */
  get quiet() {
    return this.queue
  }

  /** Says something out loud. `onStart` runs the moment the sound begins, or straight away if there can be none. */
  say(text: string, language: string, onStart: () => void) {
    const { signal } = this.turn
    const audio = this.making.then(() => this.fetch(text, language, signal)).catch((error) => {
      if (!signal.aborted) console.warn('Mimo lost its voice:', error)
      return null
    })
    this.making = audio
    this.queue = this.queue.then(async () => {
      const sound = await audio
      if (signal.aborted) return
      onStart()
      if (sound) await this.play(sound, signal)
    })
    return this.queue
  }

  /** Stops mid-sentence and forgets what was still to come. */
  hush() {
    this.turn.abort()
    this.turn = new AbortController()
    this.queue = Promise.resolve()
    this.making = Promise.resolve()
  }

  private async fetch(text: string, language: string, signal: AbortSignal) {
    this.prime()
    const response = await fetch('/api/voice/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, language }),
      signal,
    })
    if (!response.ok) throw new Error(`No sound came back (${response.status})`)
    return this.context!.decodeAudioData(await response.arrayBuffer())
  }

  private play(sound: AudioBuffer, signal: AbortSignal) {
    const context = this.context!
    const source = new AudioBufferSourceNode(context, { buffer: sound, playbackRate: VOICE.pitch })
    const meter = new AnalyserNode(context, { fftSize: 1024 })
    source.connect(meter).connect(context.destination)

    const wave = new Float32Array(meter.fftSize)
    levels.spoken = () => {
      meter.getFloatTimeDomainData(wave)
      return Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) * 5)
    }
    return new Promise<void>((resolve) => {
      const stop = () => source.stop()
      signal.addEventListener('abort', stop, { once: true })
      source.onended = () => {
        signal.removeEventListener('abort', stop)
        mute('spoken')
        resolve()
      }
      source.start()
    })
  }
}
