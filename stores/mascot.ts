import { defineStore } from 'pinia'
import { MASCOT_MOTION } from '~/config/motion'
import type { MascotState, MotionPreference } from '~/types/mascot'

/** What the mascot is doing, at the level the rest of the app cares about. Per-frame values live in the engine. */
export const useMascotStore = defineStore('mascot', () => {
  const state = ref<MascotState>('IDLE')
  /** Bumped on every request, so asking for SUCCESS twice celebrates twice. */
  const requestId = ref(0)
  const tempo = ref(MASCOT_MOTION.tempo)
  const motionPreference = ref<MotionPreference>('system')
  const systemReducesMotion = ref(false)
  /** False until the 3D scene is running, and forever if WebGL is missing. */
  const ready = ref(false)
  const unavailable = ref(false)

  const reducedMotion = computed(() =>
    motionPreference.value === 'system' ? systemReducesMotion.value : motionPreference.value === 'reduced',
  )

  function set(next: MascotState) {
    state.value = next
    requestId.value++
  }

  return { state, requestId, tempo, motionPreference, systemReducesMotion, reducedMotion, ready, unavailable, set }
})
