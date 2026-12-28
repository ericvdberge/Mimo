<script setup lang="ts">
import { Check } from '@lucide/vue'
import type { ActivityArtifact } from '#shared/artifact'

const phrases = usePhrases()
defineProps<{ artifact: ActivityArtifact; expanded: boolean; settled: boolean }>()
</script>

<template>
  <ol class="well scroll-quiet h-full overflow-y-auto px-4 py-4" tabindex="0" aria-label="Activity">
    <li v-for="(step, i) in artifact.data.steps" :key="i" class="step relative flex gap-3 pb-5 last:pb-0" :class="step.status">
      <span class="mark relative z-10 mt-0.5 grid size-5 shrink-0 place-items-center rounded-full" aria-hidden="true">
        <Check v-if="step.status === 'done'" :size="12" :stroke-width="2.75" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="text-[14.5px] leading-snug" :class="step.status === 'queued' && 'text-soft'">{{ step.label }}</p>
        <p v-if="step.detail" class="mt-0.5 truncate font-mono text-[12px] text-soft">{{ step.detail }}</p>
        <p v-else-if="step.status === 'active'" class="mt-0.5 text-[13px] text-violet">{{ phrases.ui.working }}</p>
      </div>
      <time v-if="step.time" class="mt-0.5 text-[12.5px] text-soft tabular-nums">{{ step.time }}</time>
    </li>
  </ol>
</template>

<style scoped>
.step:not(:last-child)::before {
  content: '';
  position: absolute;
  left: 9.25px;
  top: 22px;
  bottom: -2px;
  width: 1.5px;
  background: var(--color-line);
}
.done .mark { background: var(--color-mist); color: var(--color-violet); }
.queued .mark { box-shadow: inset 0 0 0 1.5px var(--color-line); }
.active .mark::before {
  content: '';
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--color-violet);
}
.active .mark::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--color-lavender);
  opacity: 0.35;
  animation: breathe 2s ease-in-out infinite;
}
@keyframes breathe { 50% { transform: scale(1.25); opacity: 0.15; } }
@media (prefers-reduced-motion: reduce) { .active .mark::after { animation: none; } }
</style>
