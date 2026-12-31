<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'
import type { ConnectionState } from '~/composables/useWorkspaceStore'

const workspace = useWorkspaceStore()
const phrases = usePhrases()

const looks = computed((): Record<ConnectionState, { label: string; hint: string; dot: string }> => ({
  demo: { label: 'Demo mode', hint: 'Running on sample content. No AI is connected.', dot: 'bg-lavender' },
  connecting: { label: phrases.value.ui.connecting, hint: '', dot: 'bg-honey animate-pulse' },
  connected: workspace.desk.copyOf && workspace.project
    ? { label: `${workspace.project.name} · ${phrases.value.ui.ownCopy.toLowerCase()}`, hint: phrases.value.ui.copyOf(phrases.value.colors[workspace.desk.color], workspace.project.name), dot: 'bg-lavender' }
    : workspace.project
    ? { label: workspace.project.name, hint: phrases.value.ui.poweredBy(workspace.project.name), dot: 'bg-sage' }
    : { label: phrases.value.ui.chooseProject, hint: '', dot: 'bg-honey' },
  offline: { label: phrases.value.ui.offline, hint: '', dot: 'bg-rose' },
}))
const look = computed(() => looks.value[workspace.connection])
</script>

<template>
  <!-- Once connected it says which project this is about, and opens the others. A copy stays with its project. -->
  <button
    v-if="workspace.connection === 'connected' && !workspace.desk.copyOf"
    type="button"
    class="flex h-10 max-w-[min(280px,50vw)] items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors"
    :class="workspace.popover === 'projects' ? 'bg-mist text-violet' : 'text-soft hover:bg-ink/6 hover:text-ink'"
    :title="look.hint"
    :aria-expanded="workspace.popover === 'projects'"
    @click="workspace.togglePopover('projects')"
  >
    <span class="size-[7px] shrink-0 rounded-full" :class="look.dot" aria-hidden="true" />
    <span class="sr-only">{{ phrases.ui.projects }}:</span>
    <span class="truncate">{{ look.label }}</span>
    <ChevronDown :size="14" class="shrink-0 transition-transform duration-200" :class="workspace.popover === 'projects' && 'rotate-180'" />
  </button>
  <p v-else class="flex items-center gap-2 px-2 text-[13px] text-soft" role="status" :title="look.hint">
    <span class="size-[7px] rounded-full" :class="look.dot" aria-hidden="true" />
    {{ look.label }}
    <span class="sr-only">{{ look.hint }}</span>
  </p>
</template>
