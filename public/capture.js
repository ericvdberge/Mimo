/**
 * Runs on the audio thread: gathers the microphone into 50 ms pieces of 16-bit
 * sound at 16 kHz. When the browser cannot supply that rate itself, every sample
 * is the average of the stretch it stands for.
 */
const RATE = 16000

registerProcessor('capture', class extends AudioWorkletProcessor {
  piece = new Int16Array(RATE / 20)
  filled = 0
  sum = 0
  count = 0
  due = 0

  process([input]) {
    for (const sample of input[0] ?? []) {
      this.sum += sample
      this.count++
      this.due += RATE
      if (this.due < sampleRate) continue
      this.due -= sampleRate
      this.piece[this.filled++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767
      this.sum = this.count = 0
      if (this.filled < this.piece.length) continue
      this.port.postMessage(this.piece, [this.piece.buffer])
      this.piece = new Int16Array(RATE / 20)
      this.filled = 0
    }
    return true
  }
})
