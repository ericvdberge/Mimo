import { isLocal } from '../../lib/local'
import { Listener, voiceInstalled } from '../../lib/voice'

const listeners = new Map<string, Promise<Listener>>()

/** Takes 16 kHz PCM for as long as the microphone is open and answers with `{ text, final }`. See `Listener`. */
export default defineWebSocketHandler({
  upgrade(request) {
    if (!isLocal(request.headers.get('host'), request.headers.get('origin')) || !voiceInstalled()) {
      return new Response('Forbidden', { status: 403 })
    }
  },
  open(peer) {
    const listener = Listener.create((text, final) => peer.send(JSON.stringify({ text, final })))
    listener.catch((error) => {
      console.error(error)
      peer.close(1011, 'Speech recognition failed to start')
    })
    listeners.set(peer.id, listener)
  },
  async message(peer, message) {
    const listener = await listeners.get(peer.id)
    const bytes = message.uint8Array()
    // An empty message is the user saying "that was it" before the pause does.
    if (!bytes.byteLength) return listener?.finish()
    listener?.feed(new Int16Array(bytes.slice().buffer))
  },
  async close(peer) {
    const listener = listeners.get(peer.id)
    listeners.delete(peer.id)
    ;(await listener?.catch(() => null))?.close()
  },
})
