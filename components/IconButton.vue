<script setup lang="ts">
import type { Component } from 'vue'

const props = defineProps<{ icon: Component; label: string; active?: boolean; size?: 'sm' | 'md' }>()

const workspace = useWorkspaceStore()
/** A hand is less exact than a mouse, so nothing is small while the camera is on. */
const small = computed(() => props.size === 'sm' && !workspace.watching)
</script>

<template>
  <button
    type="button"
    class="grid shrink-0 place-items-center rounded-full text-soft transition-colors duration-200 hover:bg-ink/6 hover:text-ink disabled:opacity-40"
    :class="[small ? 'size-8' : 'size-10', active && 'bg-mist text-violet hover:bg-mist hover:text-violet']"
    :aria-label="label"
    :title="label"
  >
    <component :is="icon" :size="small ? 16 : 19" :stroke-width="1.75" />
  </button>
</template>
