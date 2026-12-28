<script setup lang="ts">
import type { ArtifactType, OpenPanel } from '#shared/artifact'

/**
 * Every artifact on stage. The panels are ordinary Vue components in the DOM;
 * usePresentation moves them together with the mascot. Contents load on demand.
 */
const artifacts = useArtifactsStore()
const { layout } = usePresentation()

const CONTENT: Record<ArtifactType, Component> = {
  'video': defineAsyncComponent(() => import('./VideoArtifact.vue')),
  'git-diff': defineAsyncComponent(() => import('./GitDiffArtifact.vue')),
  'screenshot': defineAsyncComponent(() => import('./ScreenshotArtifact.vue')),
  'test-results': defineAsyncComponent(() => import('./TestResultsArtifact.vue')),
  'review': defineAsyncComponent(() => import('./ReviewArtifact.vue')),
  'live-preview': defineAsyncComponent(() => import('./LivePreviewArtifact.vue')),
  'activity': defineAsyncComponent(() => import('./ActivityArtifact.vue')),
  'story': defineAsyncComponent(() => import('./StoryArtifact.vue')),
  'parts': defineAsyncComponent(() => import('./PartsArtifact.vue')),
}

/**
 * Beside the mascot, docked panels sit behind the canvas (z 20) so its hands can
 * close over their edge. On narrow screens it peeks over the top instead, so they
 * go in front. A free panel floats above everything on stage, until Mimo hands
 * over something newer or another panel is touched.
 */
const freeOrder = computed(() =>
  artifacts.panels.filter(p => p.dock === 'free').sort((a, b) => a.order - b.order).map(p => p.id),
)
const latestDocked = computed(() => Math.max(0, ...artifacts.panels.filter(p => p.dock !== 'free').map(p => p.order)))
function depth(panel: OpenPanel) {
  if (panel.dock === 'free') {
    if (panel.order < latestDocked.value) return layout.value?.arrangement === 'below' ? 21 : 9
    return 30 + Math.min(18, freeOrder.value.indexOf(panel.id))
  }
  if (layout.value?.arrangement === 'below') return 22
  return artifacts.heldId === panel.id || panel.expanded ? 12 : 10
}
</script>

<template>
  <ArtifactPanel
    v-for="panel in artifacts.panels"
    :key="panel.id"
    :panel="panel"
    :artifact="artifacts.byId.get(panel.id)!"
    :style="{ zIndex: depth(panel) }"
  >
    <component
      :is="CONTENT[artifacts.byId.get(panel.id)!.type]"
      :artifact="artifacts.byId.get(panel.id)!"
      :expanded="panel.expanded"
      :settled="panel.phase === 'open'"
    />
  </ArtifactPanel>
</template>
