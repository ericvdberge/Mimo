<script setup lang="ts">
import { Maximize2, Minimize2, X } from '@lucide/vue'
import type { Artifact, OpenPanel } from '#shared/artifact'
import { ARTIFACT_ICONS } from '~/composables/artifacts/icons'
import type { Stretch } from '~/composables/gestures/HandPointer'

/**
 * The glass every artifact arrives in: title, expand, put away, and drag. Its
 * position, size and opacity are written straight to the element by the Stage.
 */
const props = defineProps<{ panel: OpenPanel; artifact: Artifact }>()

const stage = useStage()
const phrases = usePhrases()
const { raise, putAway, toggleExpanded, pickUp } = useArtifacts()
const element = useTemplateRef<HTMLElement>('element')

onMounted(() => stage.attach(props.panel.id, element.value!))
onBeforeUnmount(() => stage.detach(props.panel.id))

// Dragging ----------------------------------------------------------------
const dragging = ref(false)
let origin: { px: number; py: number; x: number; y: number } | null = null

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
  const frame = stage.frame(props.panel.id)
  origin = { px: event.clientX, py: event.clientY, x: frame.x, y: frame.y }
  // Only a real pointer can be captured. A hand sends its movements here by itself.
  if (event.isTrusted) (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!origin) return
  const dx = event.clientX - origin.px
  const dy = event.clientY - origin.py
  if (!dragging.value) {
    if (Math.hypot(dx, dy) < 5 || !pickUp(props.panel.id)) return
    dragging.value = true
  }
  move(origin.x + dx, origin.y + dy)
}

function onPointerUp() {
  origin = null
  dragging.value = false
}

/** Keeps enough of the title bar on screen to grab again. */
function move(x: number, y: number) {
  const frame = stage.frame(props.panel.id)
  frame.x = Math.min(Math.max(x, 96 - frame.w), stage.width - 96)
  frame.y = Math.min(Math.max(y, 8), stage.height - 60)
}

/** Pulled apart by two hands it becomes large, pushed together small again. Unless what is in it zooms by itself. */
function onStretch(event: CustomEvent<Stretch>) {
  const { total } = event.detail
  if (!event.defaultPrevented && (props.panel.expanded ? total < 0.75 : total > 1.3)) toggleExpanded(props.panel.id)
}

const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24],
}
function onKeydown(event: KeyboardEvent) {
  const step = NUDGE[event.key]
  if (!step || event.target !== event.currentTarget) return
  event.preventDefault()
  if (!pickUp(props.panel.id)) return
  const frame = stage.frame(props.panel.id)
  move(frame.x + step[0], frame.y + step[1])
}
</script>

<template>
  <article
    ref="element"
    class="glass panel absolute top-0 left-0 flex flex-col rounded-[24px] opacity-0"
    :class="{ 'panel-lifted': dragging, 'pointer-events-none': panel.phase === 'leaving' }"
    :aria-label="`${artifact.title}${artifact.isDemo ? ', sample content' : ''}`"
    @pointerdown="raise(panel.id)"
    @pointerenter="stage.steady(panel.id, true)"
    @pointerleave="stage.steady(panel.id, false)"
    @focusin="stage.steady(panel.id, true)"
    @focusout="stage.steady(panel.id, false)"
    data-stretch
    @stretch="onStretch"
  >
    <header
      class="flex h-[52px] shrink-0 touch-none items-center gap-2.5 rounded-t-[24px] pr-2.5 pl-4 select-none"
      :class="panel.expanded ? '' : dragging ? 'cursor-grabbing' : 'cursor-grab'"
      tabindex="0"
      data-grab
      :aria-label="phrases.ui.movable(artifact.title)"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @dblclick="toggleExpanded(panel.id)"
      @keydown="onKeydown"
    >
      <component :is="ARTIFACT_ICONS[artifact.type]" :size="17" :stroke-width="1.75" class="shrink-0 text-violet" />
      <h2 class="min-w-0 truncate text-[14.5px] font-medium tracking-[-0.01em]">{{ artifact.title }}</h2>
      <p class="min-w-0 shrink-[99] truncate text-[13px] text-soft">{{ artifact.detail }}</p>
      <span v-if="artifact.isDemo" class="ml-auto shrink-0 rounded-full bg-mist px-2.5 py-0.5 text-[12px] text-violet" title="This is demonstration data">Sample</span>
      <div class="flex shrink-0" :class="!artifact.isDemo && 'ml-auto'">
        <IconButton size="sm" :icon="panel.expanded ? Minimize2 : Maximize2" :label="panel.expanded ? phrases.ui.shrink : phrases.ui.expand" @click="toggleExpanded(panel.id)" />
        <IconButton size="sm" :icon="X" :label="phrases.ui.putAway" @click="putAway(panel.id)" />
      </div>
    </header>
    <div class="min-h-0 flex-1 px-2 pb-2">
      <slot />
    </div>
  </article>
</template>

<style scoped>
.panel {
  will-change: transform;
  contain: layout;
  visibility: hidden;
}
.panel-lifted {
  box-shadow:
    0 0 0 0.5px rgb(84 66 104 / 0.1),
    0 24px 60px -16px rgb(84 66 104 / 0.3);
}
</style>
