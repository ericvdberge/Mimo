<script setup lang="ts">
import type { ScreenshotArtifact } from '~/types/artifact'

defineProps<{ artifact: ScreenshotArtifact; expanded: boolean; settled: boolean }>()

const ZOOM = 2.4
const zoomed = ref(false)
const origin = ref('50% 50%')

/** While zoomed, the picture pans to whatever is under the pointer. */
function aim(event: PointerEvent | MouseEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  origin.value = `${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`
}

function toggle(event: MouseEvent) {
  // Keyboard presses have no position, so they zoom to the middle.
  if (!zoomed.value) {
    if (event.detail === 0) origin.value = '50% 50%'
    else aim(event)
  }
  zoomed.value = !zoomed.value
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
  >
    <img
      :src="artifact.data.src"
      :alt="artifact.data.alt"
      :width="artifact.data.width"
      :height="artifact.data.height"
      class="size-full transition-transform duration-500 ease-out-soft"
      :class="expanded || artifact.data.height > artifact.data.width ? 'object-contain' : 'object-cover object-top'"
      :style="{ transform: `scale(${zoomed ? ZOOM : 1})`, transformOrigin: origin }"
      draggable="false"
    >
    <span class="glass absolute bottom-2.5 left-2.5 rounded-full px-3 py-1 text-[12.5px] text-soft tabular-nums opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
      {{ artifact.data.width }} × {{ artifact.data.height }}
    </span>
  </button>
</template>
