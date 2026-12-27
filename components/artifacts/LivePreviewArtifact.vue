<script setup lang="ts">
import { Monitor, RotateCw, Smartphone } from '@lucide/vue'
import type { LivePreviewArtifact } from '~/types/artifact'

const props = defineProps<{ artifact: LivePreviewArtifact; expanded: boolean; settled: boolean }>()

/** A running app needs its own origin to work. That is only safe because it is not ours. */
const sandbox = computed(() => (new URL(props.artifact.data.src, location.href).origin === location.origin
  ? 'allow-scripts'
  : 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups'))

const phrases = usePhrases()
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
      <IconButton size="sm" :icon="Monitor" :label="phrases.ui.wide" :active="!phone" :aria-pressed="!phone" @click="phone = false" />
      <IconButton size="sm" :icon="Smartphone" :label="phrases.ui.phone" :active="phone" :aria-pressed="phone" @click="phone = true" />
      <IconButton size="sm" :icon="RotateCw" :label="phrases.ui.reload" @click="reload" />
    </div>
    <div class="viewport min-h-0 flex-1 overflow-hidden rounded-[16px] bg-ink/5">
      <iframe
        :key="run"
        :src="artifact.data.src"
        :title="artifact.title"
        class="frame block bg-paper"
        :class="{ phone }"
        :sandbox="sandbox"
        @load="loaded = true"
      />
    </div>
  </div>
</template>

<style scoped>
/* The app gets the width of a real screen and is scaled to fit, so it looks the way its users see it. */
.viewport { container-type: size; }
.frame {
  --width: 1120px;
  --scale: tan(atan2(100cqw, var(--width)));
  width: var(--width);
  height: calc(100cqh / var(--scale));
  transform: scale(var(--scale));
  transform-origin: 0 0;
}
.frame.phone {
  --width: 390px;
  --scale: min(1, tan(atan2(100cqh, 700px)));
  translate: calc(50cqw - var(--width) * var(--scale) / 2);
}
</style>
