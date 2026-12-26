<script setup lang="ts">
import { Monitor, RotateCw, Smartphone } from '@lucide/vue'
import type { LivePreviewArtifact } from '~/types/artifact'

defineProps<{ artifact: LivePreviewArtifact; expanded: boolean; settled: boolean }>()

const phone = ref(false)
/** Changing the key remounts the frame, which is a clean reload. */
const run = ref(0)
const loaded = ref(false)
function reload() {
  loaded.value = false
  run.value++
}
</script>

<template>
  <div class="flex h-full flex-col gap-2">
    <div class="flex items-center gap-1">
      <p class="mr-auto flex min-w-0 items-center gap-2 rounded-full bg-ink/5 px-3.5 py-1.5 text-[13px] text-soft">
        <span class="size-1.5 rounded-full" :class="loaded ? 'bg-sage' : 'animate-pulse bg-lavender'" aria-hidden="true" />
        <span class="truncate">{{ artifact.data.label }}</span>
      </p>
      <IconButton size="sm" :icon="Monitor" label="Desktop width" :active="!phone" :aria-pressed="!phone" @click="phone = false" />
      <IconButton size="sm" :icon="Smartphone" label="Phone width" :active="phone" :aria-pressed="phone" @click="phone = true" />
      <IconButton size="sm" :icon="RotateCw" label="Reload" @click="reload" />
    </div>
    <div class="min-h-0 flex-1 overflow-hidden rounded-[16px] bg-[#dfe7d8]">
      <iframe
        :key="run"
        :src="artifact.data.src"
        :title="artifact.title"
        class="mx-auto block h-full bg-[#e4ebdd] transition-[width] duration-500 ease-out-soft"
        :class="phone ? 'w-[340px] max-w-full' : 'w-full'"
        sandbox="allow-scripts"
        @load="loaded = true"
      />
    </div>
  </div>
</template>
