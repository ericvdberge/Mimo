<script setup lang="ts">
/**
 * Connects the mascot to the person in front of it: where they point, when they
 * tap, and whether their system asks for less motion. It lives outside the canvas.
 */
const mascot = useMascotStore()
const workspace = useWorkspaceStore()
const stage = useStage()
const { rest, setState } = useMascot()

const LazyScene = defineAsyncComponent(() => import('./MascotScene.vue'))
const emit = defineEmits<{ view: [] }>()

const surface = useTemplateRef<HTMLElement>('surface')
const GREETINGS = ['That tickles.', 'Hello again.', 'Still here.', 'Boop.']
let taps = 0

function overHead(event: PointerEvent) {
  const head = stage.head()
  return !!head && Math.hypot(event.clientX - head.x, (event.clientY - head.y) * 0.85) < head.radius * 1.15
}

function onMove(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  stage.movePointer(event.clientX, event.clientY)
}

function onHover(event: PointerEvent) {
  const cursor = overHead(event) ? 'pointer' : ''
  if (surface.value && surface.value.style.cursor !== cursor) surface.value.style.cursor = cursor
}

function onTap(event: PointerEvent) {
  workspace.popover = null
  if (!overHead(event)) return
  stage.engine?.boop()
  if (workspace.busy || workspace.listening) return
  workspace.say(GREETINGS[taps++ % GREETINGS.length]!)
  if (taps % 4 === 0) setState('SUCCESS')
  else if (mascot.state !== 'PRESENTING') rest()
}

function onView() {
  mascot.ready = true
  emit('view')
}

let query: MediaQueryList | undefined
const readPreference = () => { mascot.systemReducesMotion = !!query?.matches }
const onLeave = () => stage.leavePointer()

onMounted(() => {
  query = matchMedia('(prefers-reduced-motion: reduce)')
  readPreference()
  query.addEventListener('change', readPreference)
  window.addEventListener('pointermove', onMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)

  const probe = document.createElement('canvas')
  if (!probe.getContext('webgl2')) mascot.unavailable = true
})

onBeforeUnmount(() => {
  query?.removeEventListener('change', readPreference)
  window.removeEventListener('pointermove', onMove)
  document.documentElement.removeEventListener('pointerleave', onLeave)
  mascot.ready = false
})

const mounted = ref(false)
onMounted(() => { mounted.value = true })
</script>

<template>
  <div ref="surface" class="absolute inset-0 select-none" aria-hidden="true" @pointermove="onHover" @pointerdown="onTap" />
  <div
    class="scene pointer-events-none absolute inset-0 z-20 transition-opacity duration-1000"
    :class="mascot.ready ? 'opacity-100' : 'opacity-0'"
    role="img"
    aria-label="Mimo, a small robot made from an old chest of drawers, on one wheel"
  >
    <LazyScene v-if="mounted && !mascot.unavailable" @view="onView" @failed="mascot.unavailable = true" />
  </div>
</template>

<style scoped>
/* TresJS turns pointer events back on inline. The canvas covers docked panels, so it must never catch them. */
.scene :deep(canvas) { pointer-events: none !important; }
</style>
