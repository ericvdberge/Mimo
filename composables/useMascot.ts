import { MASCOT_MOTION } from '~/config/motion'
import type { MascotState } from '~/types/mascot'

let returnTimer: ReturnType<typeof setTimeout> | undefined

/** What the rest of the app uses to talk to the mascot. */
export function useMascot() {
  const mascot = useMascotStore()
  const artifacts = useArtifactsStore()

  /** Where it settles when nothing else is going on. */
  const restingState = (): MascotState => (artifacts.heldId ? 'PRESENTING' : 'IDLE')

  function setState(state: MascotState) {
    clearTimeout(returnTimer)
    mascot.set(state)
    const { returnAfter } = MASCOT_MOTION.states[state]
    if (returnAfter) returnTimer = setTimeout(() => mascot.set(restingState()), (returnAfter * 1000) / mascot.tempo)
  }

  function rest() {
    setState(restingState())
  }

  return {
    state: computed(() => mascot.state),
    reducedMotion: computed(() => mascot.reducedMotion),
    setState,
    rest,
  }
}
