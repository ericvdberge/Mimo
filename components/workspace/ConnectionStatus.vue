<script setup lang="ts">
import type { ConnectionState } from '~/stores/workspace'

const workspace = useWorkspaceStore()
const phrases = usePhrases()

const looks = computed((): Record<ConnectionState, { label: string; hint: string; dot: string }> => ({
  demo: { label: 'Demo mode', hint: 'Running on sample content. No AI is connected.', dot: 'bg-lavender' },
  connecting: { label: phrases.value.ui.connecting, hint: '', dot: 'bg-honey animate-pulse' },
  connected: { label: workspace.project ?? '', hint: phrases.value.ui.poweredBy(workspace.project ?? ''), dot: 'bg-sage' },
  offline: { label: phrases.value.ui.offline, hint: '', dot: 'bg-rose' },
}))
const look = computed(() => looks.value[workspace.connection])
</script>

<template>
  <p class="flex items-center gap-2 px-2 text-[13px] text-soft" role="status" :title="look.hint">
    <span class="size-[7px] rounded-full" :class="look.dot" aria-hidden="true" />
    {{ look.label }}
    <span class="sr-only">{{ look.hint }}</span>
  </p>
</template>
