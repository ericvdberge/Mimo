import { MascotEngine } from './MascotEngine'
import { COATS } from './look'
import { MASCOT_MOTION } from './motion'
import type { MascotRig } from './rig'

/**
 * Gives a rig its life and keeps it in step with the store. Reactive state only
 * crosses over when something changes; the frame loop itself never touches Vue.
 */
export function useMascotAnimation(rig: MascotRig) {
  const mascot = useMascotStore()
  const stage = useStage()
  const workspace = useWorkspaceStore()
  const config = { ...MASCOT_MOTION, tempo: mascot.tempo }
  const engine = new MascotEngine(rig, config)

  watch(() => mascot.tempo, (tempo) => { config.tempo = tempo })
  watch(() => mascot.reducedMotion, (reduced) => { engine.motion = reduced ? 0.12 : 1 }, { immediate: true })
  watch(() => mascot.requestId, () => engine.setState(mascot.state))
  engine.setState(mascot.state)
  watch(() => workspace.desk.color, color => engine.arrive(COATS[color]), { immediate: true })

  stage.engine = engine
  onScopeDispose(() => {
    if (stage.engine === engine) stage.engine = null
    engine.dispose()
  })

  return { engine, tick: (delta: number) => stage.tick(delta) }
}
