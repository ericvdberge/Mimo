import { HandControl, type Track } from './HandControl'
import { HandPointer } from './HandPointer'
import { readHand, type SeenHand } from './reading'
import { CameraError, openEyes } from './watch'

let camera: AbortController | null = null
let control: HandControl | null = null
let pointer: HandPointer | null = null
let seen: SeenHand[] = []
let last = 0

/** Remembers that you have seen what your hands can do. */
const EXPLAINED = 'mimo-gestures'

/** Your hands in front of the camera, as a second mouse and a few signs. */
export function useGestures() {
  const workspace = useWorkspaceStore()
  const artifacts = useArtifactsStore()
  const walks = useWalkStore()
  const stage = useStage()
  const phrases = usePhrases()
  const note = useNote()
  const { stop: stopMimo } = useCompanion()
  const { finishPart } = useWalk()

  /** The part you are reading, if you have not ticked it off yet. */
  function unseenPart() {
    const reading = artifacts.panels
      .filter(panel => panel.phase === 'open')
      .toSorted((a, b) => Number(b.id === artifacts.heldId) - Number(a.id === artifacts.heldId) || b.order - a.order)
      .map(panel => artifacts.byId.get(panel.id))
      .find(item => item?.type === 'git-diff' && item.data.part)
    return reading?.type === 'git-diff' && !walks.isSeen(reading.data.part!) ? reading : undefined
  }

  const signs = {
    thumb: {
      // While you are writing, a thumb is about that, also when there is nothing to place yet.
      means: () => (note.value ? note.value.ready() : !!unseenPart()),
      act: () => (note.value ? note.value.place() : void finishPart(unseenPart()!)),
    },
    palm: { means: () => workspace.busy || workspace.speaking, act: stopMimo },
  }

  /** Once per frame, with the rest of the stage. */
  function tick() {
    const now = performance.now()
    control!.resize(stage.width, stage.height)
    control!.tick(Math.min(0.1, (now - last) / 1000), now)
    last = now
    if (workspace.doing !== control!.doing) workspace.doing = control!.doing
  }

  async function start() {
    const mine = (camera = new AbortController())
    if (!workspace.busy && !workspace.speaking) workspace.say(phrases.value.openingEyes, 'activity')
    const lost = (error: Error) => {
      console.error(error)
      if (camera === mine) stop(error instanceof CameraError ? phrases.value.noCamera : phrases.value.failed)
    }
    try {
      const eyes = await openEyes((hands, aspect) => {
        seen = hands
        control?.see(hands.map(hand => readHand(hand, aspect)).filter(hand => !!hand), performance.now())
      }, lost, mine.signal)
      if (mine.signal.aborted) return
      const page = (pointer = new HandPointer())
      control = new HandControl({
        hover: at => page.hover(at),
        leave: () => page.leave(),
        press: at => page.press(at),
        drag: at => page.drag(at),
        release: clean => page.release(clean),
        stretch: (factor, total, at) => page.stretch(factor, total, at),
        settle: () => page.settle(),
        means: sign => signs[sign].means(),
        sign: sign => signs[sign].act(),
      })
      last = performance.now()
      stage.listeners.add(tick)
      workspace.watching = eyes.stream
      if (!workspace.busy && !workspace.speaking) workspace.say(phrases.value.watching)
      if (!localStorage.getItem(EXPLAINED)) {
        localStorage.setItem(EXPLAINED, 'seen')
        workspace.popover = 'gestures'
      }
    } catch (error) {
      if (!mine.signal.aborted) lost(error as Error)
    }
  }

  /** Closes the camera. It never opens by itself, also not when it was on last time. */
  function stop(reason?: string) {
    camera?.abort(new DOMException('Stopped', 'AbortError'))
    camera = null
    stage.listeners.delete(tick)
    pointer?.release(false)
    pointer?.leave()
    pointer = control = null
    seen = []
    workspace.watching = null
    workspace.doing = null
    if (workspace.popover === 'gestures') workspace.popover = null
    if (reason) workspace.say(reason)
    else if (!workspace.busy && !workspace.speaking) workspace.say(phrases.value.ready)
  }

  return {
    stop,
    toggle: () => (camera ? stop() : void start()),
    /** The hands on screen, for drawing. Read once per frame. */
    hands: (): Track[] => control?.tracks ?? [],
    /** The hands in the picture of the camera. */
    seen: () => seen,
  }
}
