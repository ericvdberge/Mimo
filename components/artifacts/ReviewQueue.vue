<script setup lang="ts">
import { Clock, Pause, Play } from '@lucide/vue'

/** How long the line is, and a way to go on after a stop. */
const phrases = usePhrases()
const review = useReviewStore()
const { goOn } = useCompanion()

const waiting = computed(() => review.queue.filter(comment => comment.status === 'queued').length)
</script>

<template>
  <span v-if="waiting" class="flex items-center gap-2">
    <span class="flex items-center gap-1.5 tabular-nums"><component :is="review.paused ? Pause : Clock" :size="14" :stroke-width="2" aria-hidden="true" />{{ review.paused ? phrases.heldUp(waiting) : phrases.inLine(waiting) }}</span>
    <button v-if="review.paused" type="button" class="flex items-center gap-1.5 rounded-full bg-mist px-3 py-1 text-violet transition-colors hover:bg-lavender/40" @click="goOn"><Play :size="13" :stroke-width="2.25" aria-hidden="true" />{{ phrases.ui.goOn }}</button>
  </span>
</template>
