<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon: Component; label: string; active?: boolean; size?: 'sm' | 'md' }>()
</script>

<template>
  <button
    type="button"
    class="grid shrink-0 place-items-center rounded-full text-soft transition-colors duration-200 hover:bg-ink/6 hover:text-ink disabled:opacity-40"
    :class="[size === 'sm' ? 'size-8' : 'size-10', active && 'bg-mist text-violet hover:bg-mist hover:text-violet']"
    :aria-label="label"
    :title="label"
  >
    <component :is="icon" :size="size === 'sm' ? 16 : 19" :stroke-width="1.75" />
  </button>
</template>
