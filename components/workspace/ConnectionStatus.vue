<script setup lang="ts">
import type { ConnectionState } from '~/stores/workspace'

const workspace = useWorkspaceStore()

const LOOK: Record<ConnectionState, { label: string; hint: string; dot: string }> = {
  demo: { label: 'Demo mode', hint: 'Running on sample content. No AI is connected.', dot: 'bg-lavender' },
  connecting: { label: 'Connecting', hint: 'Reaching the companion.', dot: 'bg-honey animate-pulse' },
  connected: { label: 'Connected', hint: 'The companion is online.', dot: 'bg-sage' },
  offline: { label: 'Offline', hint: 'The companion can’t be reached.', dot: 'bg-rose' },
}
const look = computed(() => LOOK[workspace.connection])
</script>

<template>
  <p class="flex items-center gap-2 px-2 text-[13px] text-soft" role="status" :title="look.hint">
    <span class="size-[7px] rounded-full" :class="look.dot" aria-hidden="true" />
    {{ look.label }}
    <span class="sr-only">{{ look.hint }}</span>
  </p>
</template>
