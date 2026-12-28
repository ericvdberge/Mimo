<script setup lang="ts">
/** How long the line is, and a way to go on after a stop. */
const phrases = usePhrases()
const review = useReviewStore()
const { goOn } = useCompanion()

const waiting = computed(() => review.queue.filter(comment => comment.status === 'queued').length)
</script>

<template>
  <span v-if="waiting" class="flex items-center gap-2">
    <span class="tabular-nums">{{ review.paused ? phrases.heldUp(waiting) : phrases.inLine(waiting) }}</span>
    <button v-if="review.paused" type="button" class="rounded-full bg-mist px-3 py-1 text-violet transition-colors hover:bg-lavender/40" @click="goOn">{{ phrases.ui.goOn }}</button>
  </span>
</template>
