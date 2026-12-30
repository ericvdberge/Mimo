<script setup lang="ts">
import { gsap } from 'gsap'

/**
 * The whole page. Back to front: ambience, docked panels, the canvas, the
 * caption, free panels, and the controls. The canvas sits above docked panels so
 * the mascot's hands can close over their edges.
 */
const workspace = useWorkspaceStore()
const stage = useStage()
const { relayout } = usePresentation()
const { connect, goTo } = useCompanion()
const { stop: closeCamera } = useGestures()

/** Without a canvas there is no render loop, so the panels borrow GSAP's. */
function fallbackTick() {
  if (!stage.lens) stage.tick(1 / 60)
}

/** The canvas reports its own size through `view`. This covers the time before it exists, and pages without one. */
function onResize() {
  if (stage.lens) return
  stage.width = window.innerWidth
  stage.height = window.innerHeight
  relayout(false)
}

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (workspace.popover) workspace.popover = null
  else if (workspace.overview) void goTo(workspace.deskId)
}

onMounted(() => {
  void connect()
  onResize()
  gsap.ticker.add(fallbackTick)
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  if (workspace.watching) closeCamera()
  gsap.ticker.remove(fallbackTick)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="fixed inset-0 isolate overflow-hidden">
    <div class="ambience absolute inset-0" aria-hidden="true" />
    <div class="contents" :inert="workspace.overview">
      <MascotController @view="relayout(false)" />
      <MascotCaption />
      <ArtifactPresentation />
    </div>
    <Transition name="pop"><DeskOverview v-if="workspace.overview" /></Transition>
    <WorkspaceHeader />

    <footer class="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex items-end justify-between gap-4 px-7 pb-7 max-lg:flex-col max-lg:items-center max-lg:gap-3 max-lg:pb-5">
      <div class="flex flex-1 items-end gap-3 max-lg:hidden">
        <Transition name="pop"><HandMirror v-if="workspace.watching" class="pointer-events-auto" /></Transition>
        <ArtifactDrawers v-if="!workspace.overview" class="pointer-events-auto" />
      </div>
      <ConversationInput class="pointer-events-auto" />
      <div class="flex flex-1 flex-col items-end gap-3 max-lg:hidden">
        <DeskKnock class="pointer-events-auto" />
        <DemoControls v-if="!workspace.overview" class="pointer-events-auto" />
      </div>
      <DeskKnock class="pointer-events-auto order-first lg:hidden" />
      <div v-if="!workspace.overview" class="pointer-events-auto flex w-[min(620px,calc(100vw-32px))] justify-between lg:hidden">
        <ArtifactDrawers />
        <DemoControls />
      </div>
    </footer>
    <HandCursors v-if="workspace.watching" />
  </main>
</template>

<style scoped>
/* One pool of light where the mascot stands. */
.ambience {
  background: radial-gradient(58% 50% at 50% 52%, rgb(255 253 250 / 0.55), transparent 72%), var(--color-ivory);
}
</style>
