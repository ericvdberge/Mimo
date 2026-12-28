<script setup lang="ts">
import type { ScreenshotArtifact } from '#shared/artifact'
import type { Stretch } from '~/composables/gestures/HandPointer'

defineProps<{ artifact: ScreenshotArtifact; expanded: boolean; settled: boolean }>()

const ZOOM = 2.4
const CLOSEST = 6
const zoom = ref(1)
const zoomed = computed(() => zoom.value > 1)
const origin = ref('50% 50%')

/** While zoomed, the picture pans to whatever is under the pointer. */
function aim({ currentTarget, clientX, clientY }: Pick<MouseEvent, 'currentTarget' | 'clientX' | 'clientY'>) {
  const box = (currentTarget as HTMLElement).getBoundingClientRect()
  origin.value = `${((clientX - box.left) / box.width) * 100}% ${((clientY - box.top) / box.height) * 100}%`
}

/** Two hands zoom in as far as they like. */
function onStretch(event: CustomEvent<Stretch>) {
  event.preventDefault()
  const { factor, x, y } = event.detail
  if (!zoomed.value) aim({ currentTarget: event.currentTarget, clientX: x, clientY: y })
  zoom.value = Math.min(CLOSEST, Math.max(1, zoom.value * factor))
}

function toggle(event: MouseEvent) {
  // Keyboard presses have no position, so they zoom to the middle.
  if (!zoomed.value) {
    if (event.detail === 0) origin.value = '50% 50%'
    else aim(event)
  }
  zoom.value = zoomed.value ? 1 : ZOOM
}
</script>

<template>
  <button
    type="button"
    class="group relative block size-full overflow-hidden rounded-[16px] bg-mist"
    :class="zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'"
    :aria-label="zoomed ? 'Zoom out' : 'Zoom in'"
    :aria-pressed="zoomed"
    @click="toggle"
    @pointermove="zoomed && aim($event)"
    @stretch="onStretch"
  >
    <img
      :src="artifact.data.src"
      :alt="artifact.data.alt"
      :width="artifact.data.width"
      :height="artifact.data.height"
      class="size-full transition-transform duration-500 ease-out-soft"
      :class="expanded || artifact.data.height > artifact.data.width ? 'object-contain' : 'object-cover object-top'"
      :style="{ transform: `scale(${zoom})`, transformOrigin: origin }"
      draggable="false"
    >
    <span class="glass absolute bottom-2.5 left-2.5 rounded-full px-3 py-1 text-[12.5px] text-soft tabular-nums opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
      {{ artifact.data.width }} × {{ artifact.data.height }}
    </span>
  </button>
</template>
