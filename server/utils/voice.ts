import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sherpa from 'sherpa-onnx-node'
import type { Heard } from '#shared/companion'
import { VOICE } from '#shared/voice'
import { Nearby, WINDOW } from './nearby.ts'

/** Speech runs on this machine. No audio leaves it. `npm run setup` downloads the models. */
const dir = resolve('.voice')
const at = (...path: string[]) => join(dir, ...path)

export const voiceInstalled = () => ['vad.onnx', 'asr/tokens.txt', 'tts/tts.json'].every(file => existsSync(at(file)))

/** Loads something on first use and hands out the same one after that. A failed load is tried again. */
function once<T>(load: () => Promise<T>) {
  let loading: Promise<T> | undefined
  return () => (loading ??= load().catch((error) => {
    loading = undefined
    throw error
  }))
}

const ears = once(() => sherpa.OfflineRecognizer.createAsync({
  featConfig: { sampleRate: VOICE.sampleRate, featureDim: 80 },
  modelConfig: {
    transducer: {
      encoder: at('asr/encoder.int8.onnx'),
      decoder: at('asr/decoder.int8.onnx'),
      joiner: at('asr/joiner.int8.onnx'),
    },
    tokens: at('asr/tokens.txt'),
    modelType: 'nemo_transducer',
    numThreads: 3,
    provider: 'cpu',
    debug: 0,
  },
}))

const mouth = once(() => sherpa.OfflineTts.createAsync({
  model: {
    supertonic: {
      durationPredictor: at('tts/duration_predictor.int8.onnx'),
      textEncoder: at('tts/text_encoder.int8.onnx'),
      vectorEstimator: at('tts/vector_estimator.int8.onnx'),
      vocoder: at('tts/vocoder.int8.onnx'),
      ttsJson: at('tts/tts.json'),
      unicodeIndexer: at('tts/unicode_indexer.bin'),
      voiceStyle: at('tts/voice.bin'),
    },
    numThreads: 2,
    provider: 'cpu',
    debug: 0,
  },
  maxNumSentences: 1,
}))

/** Loads both models ahead of the first word. */
export const warmUp = () => Promise.all([ears(), mouth()])

export async function speak(text: string, language: string) {
  const { samples, sampleRate } = await (await mouth()).generateAsync({
    text,
    sid: VOICE.speaker,
    speed: VOICE.speed,
    enableExternalBuffer: false,
    generationConfig: { sid: VOICE.speaker, speed: VOICE.speed, numSteps: VOICE.steps, extra: { lang: language } },
  })
  return toWav(trim(samples, sampleRate), sampleRate)
}

/** Every line comes with half a second of silence on both ends. Only a short breath stays. */
function trim(samples: Float32Array, sampleRate: number) {
  const loud = (sample: number) => Math.abs(sample) > 0.01
  const first = samples.findIndex(loud)
  if (first < 0) return samples
  return samples.subarray(Math.max(0, first - 0.04 * sampleRate), samples.findLastIndex(loud) + 0.2 * sampleRate)
}

function toWav(samples: Float32Array, sampleRate: number) {
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + samples.length * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + i * 2)
  }
  return wav
}

const seconds = (s: number) => Math.round(s * VOICE.sampleRate)
/** Whole windows, so what is kept lines up with what `Nearby` knows about it. */
const LEAD = Math.ceil(seconds(1.5) / WINDOW) * WINDOW

type OnHeard = (heard: Heard) => void

/** “Mimo”, and what the recognizer sometimes makes of it. */
const NAME = /\b[mn](?:i|ie|e|y)s?m+o\b/i

/**
 * Listens for as long as the microphone is open. Feed it audio as it arrives. For
 * every message it reports an empty text the moment someone starts to talk, then
 * the text so far, and the final text once they have been quiet for a moment.
 * A final text can be empty too: then it was only a noise. Voices further away than
 * yours do not start a message, do not keep one going, and are left out of it. As long
 * as it does not know how loud you are, it only waits for someone who says “Mimo”.
 */
export class Listener {
  private readonly audio = new Float32Array(VOICE.longest * VOICE.sampleRate)
  private length = 0
  private checked = 0
  /** Where the current message starts, or -1 while nobody talks. */
  private start = -1
  private noticed = 0
  private lastVoice = 0
  private lastDecode = 0
  /** Texts come out in the order things were said. */
  private work: Promise<void> = Promise.resolve()
  private guessing = false
  private closed = false

  private constructor(
    private readonly recognizer: Awaited<ReturnType<typeof ears>>,
    private readonly vad: InstanceType<typeof sherpa.Vad>,
    private readonly onHeard: OnHeard,
    private readonly nearby: Nearby,
  ) {}

  /** `close` is how loud you are close to the microphone, if that is known. */
  static async create(onHeard: OnHeard, close: number | null) {
    const vad = new sherpa.Vad({
      sileroVad: { model: at('vad.onnx'), threshold: 0.5, minSilenceDuration: 0.25, minSpeechDuration: 0.15, windowSize: WINDOW, maxSpeechDuration: VOICE.longest },
      sampleRate: VOICE.sampleRate,
      numThreads: 1,
      provider: 'cpu',
      debug: 0,
    }, VOICE.longest)
    return new Listener(await ears(), vad, onHeard, new Nearby(close))
  }

  feed(chunk: Int16Array) {
    if (this.closed) return
    if (this.length + chunk.length > this.audio.length) this.finish()
    for (let i = 0; i < chunk.length; i++) this.audio[this.length + i] = chunk[i]! / 32768
    this.length += chunk.length

    while (this.length - this.checked >= WINDOW) {
      const window = this.audio.slice(this.checked, this.checked + WINDOW)
      this.vad.acceptWaveform(window)
      this.checked += WINDOW
      while (!this.vad.isEmpty()) this.vad.pop()
      if (!this.nearby.hear(window, this.vad.isDetected())) continue
      if (this.start < 0) {
        // It can miss a soft or short first word, so keep a good bit of what came before.
        this.start = Math.max(0, this.checked - LEAD)
        this.noticed = this.lastDecode = this.checked
        this.work = this.work.then(() => { if (!this.learning) this.tell({ text: '', final: false }) })
      }
      this.lastVoice = this.checked
    }

    if (this.start < 0) this.forget()
    else if (this.checked - this.lastVoice > seconds(VOICE.pause)) this.finish()
    // Half a word is often taken for another language, so the first guess waits for a little more.
    else if (!this.guessing && !this.learning && this.length - this.noticed > seconds(0.9) && this.length - this.lastDecode > seconds(0.4)) this.guess()
  }

  /** Ends the current message now, with whatever has been said. What comes after it is a new one. */
  finish() {
    if (this.start >= 0) void this.decode(true)
    else this.nearby.finish()
    this.start = -1
    this.length = this.checked = 0
    this.vad.reset()
  }

  close() {
    this.closed = true
  }

  /** While nobody talks, only the last moment is kept. */
  private forget() {
    if (this.checked < 2 * LEAD) return
    const old = this.checked - LEAD
    this.audio.copyWithin(0, old, this.length)
    this.length -= old
    this.checked -= old
    this.nearby.forget(old / WINDOW)
  }

  private guess() {
    this.lastDecode = this.length
    this.guessing = true
    void this.decode(false).then(() => { this.guessing = false })
  }

  private decode(final: boolean) {
    const samples = this.nearby.only(this.audio.slice(this.start, this.length), this.start / WINDOW)
    const loudest = final ? this.nearby.finish() : null
    return (this.work = this.work.then(async () => {
      if (this.closed) return
      const stream = this.recognizer.createStream()
      stream.acceptWaveform({ samples, sampleRate: VOICE.sampleRate })
      const text = await this.recognizer.decodeAsync(stream).then(result => result.text.trim(), (error) => {
        console.error(error)
        return ''
      })
      if (loudest === null) {
        if (text) this.tell({ text, final })
        return
      }
      const { learning } = this
      if (learning && !NAME.test(text)) return
      if (text) this.nearby.learn(loudest)
      this.tell(learning ? { text: '', final, voice: 'learnt', close: this.nearby.close! } : { text, final, close: this.nearby.close! })
    }))
  }

  private get learning() {
    return this.nearby.close === null
  }

  private tell(heard: Heard) {
    if (!this.closed) this.onHeard(heard)
  }
}
