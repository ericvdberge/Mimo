<script setup lang="ts">
/** What Mimo is saying. It floats above the head and follows it around the stage. */
const workspace = useWorkspaceStore()
const { layout } = usePresentation()

const place = computed(() => {
  const at = layout.value?.caption
  return at
    ? { left: '0', width: `${at.width}px`, transform: `translate3d(${at.x - at.width / 2}px, calc(${at.y}px - 100%), 0)` }
    : { left: '50%', width: 'min(760px, 90vw)', transform: 'translate3d(-50%, 116px, 0)' }
})
const tone = computed(() => ({
  greeting: 'text-[clamp(26px,3.1vw,42px)] leading-[1.12] font-normal tracking-[-0.035em]',
  reply: 'text-[19px] leading-[1.32] tracking-[-0.015em]',
  activity: 'text-[15px] text-soft',
}[workspace.caption.tone]))
</script>

<template>
  <div
    class="caption pointer-events-none absolute top-0 z-[25] text-center select-none"
    :class="layout && 'caption-moves'"
    :style="place"
    aria-live="polite"
  >
    <Transition name="say" mode="out-in">
      <p :key="`${workspace.deskId}-${workspace.caption.id}`" class="text-balance" :class="tone">
        {{ workspace.caption.text }}<span v-if="workspace.caption.tone === 'activity'" class="dots" aria-hidden="true"><i /><i /><i /></span>
      </p>
    </Transition>
  </div>
</template>

<style scoped>
.caption-moves { transition: transform 0.5s cubic-bezier(0.5, 0, 0.15, 1); }

.say-enter-active { transition: opacity 0.22s ease, transform 0.35s var(--ease-out-soft), filter 0.22s ease; }
.say-leave-active { transition: opacity 0.1s ease; }
.say-enter-from { opacity: 0; transform: translateY(8px); filter: blur(4px); }
.say-leave-to { opacity: 0; }

.dots { display: inline-flex; gap: 3px; margin-left: 5px; }
.dots i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  animation: dot 1.3s ease-in-out infinite;
}
.dots i:nth-child(2) { animation-delay: 0.16s; }
.dots i:nth-child(3) { animation-delay: 0.32s; }
@keyframes dot {
  0%, 70%, 100% { opacity: 0.3; transform: none; }
  35% { opacity: 1; transform: translateY(-2px); }
}

@media (prefers-reduced-motion: reduce) {
  .caption-moves { transition: none; }
  .say-enter-from { transform: none; filter: none; }
  .dots i { animation: none; opacity: 0.6; }
}
</style>
