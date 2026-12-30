<script setup lang="ts">
import { Bot, CornerUpLeft, EyeOff, Send, Undo2, User } from '@lucide/vue'
import type { ReviewComment, ReviewStatus } from '#shared/artifact'
import { STATUS_ICONS } from '~/composables/artifacts/icons'

/** One comment with everything said about it, and what you can do with it now. */
const props = defineProps<{
  comment: ReviewComment
  /** False while the panel is still being handed over. Answers appear after that. */
  settled: boolean
  /** Milliseconds before the answers appear. */
  delay?: number
}>()

const phrases = usePhrases()
const review = useReviewStore()

const STATUS_LOOK: Record<ReviewStatus, string> = {
  open: 'bg-mist text-violet',
  queued: 'bg-ink/5 text-soft',
  working: 'bg-mist text-violet',
  fixed: 'bg-sage-mist text-sage',
}

const isSent = computed(() => props.comment.sent && props.comment.status === 'open')

const replying = ref(false)
const draft = ref('')
function reply(text: string) {
  review.reply(props.comment, text)
  draft.value = ''
  replying.value = false
}
</script>

<template>
  <div class="text-[14.5px] leading-snug">
    <div class="flex items-center gap-3">
      <div class="min-w-0 flex-1"><slot /></div>
      <span class="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] leading-normal transition-colors duration-300" :class="STATUS_LOOK[comment.status]">
        <component :is="isSent ? Send : STATUS_ICONS[comment.status]" :class="comment.status === 'working' && 'animate-spin motion-reduce:animate-none'" :size="13" :stroke-width="2.25" aria-hidden="true" />
        {{ isSent ? phrases.ui.sent : phrases.ui.status[comment.status] }}
      </span>
    </div>
    <slot name="code" />
    <p v-if="comment.title" class="mt-2 font-medium">{{ comment.title }}</p>
    <p
      v-for="(message, i) in comment.messages"
      :key="i"
      class="mt-2 flex gap-2"
      :class="i > 0 && ['later', settled && 'here']"
      :style="{ animationDelay: `${delay ?? 0}ms` }"
    >
      <span class="mt-px grid size-5 shrink-0 place-items-center rounded-full" :class="message.by === 'you' ? 'bg-ink/6 text-soft' : 'bg-sage-mist text-sage'" role="img" :aria-label="message.by === 'you' ? phrases.ui.you : 'Mimo'" :title="message.by === 'you' ? phrases.ui.you : 'Mimo'">
        <component :is="message.by === 'you' ? User : Bot" :size="13" :stroke-width="2" />
      </span>
      <span class="min-w-0 break-words whitespace-pre-line">{{ message.text }}</span>
    </p>
    <RemarkField
      v-if="replying"
      v-model="draft"
      class="mt-3"
      :label="phrases.ui.replyField"
      :placeholder="phrases.ui.replyField"
      @submit="reply"
      @cancel="replying = false"
    />
    <div v-else-if="comment.status !== 'working'" class="mt-1 ml-4 flex gap-1 text-[13px]">
      <button type="button" class="flex items-center gap-1.5 rounded-full px-3 py-1 text-violet transition-colors hover:bg-mist" @click="comment.status === 'queued' ? review.takeBack(comment) : (replying = true)">
        <component :is="comment.status === 'queued' ? Undo2 : CornerUpLeft" :size="14" :stroke-width="2" aria-hidden="true" />
        {{ comment.status === 'queued' ? phrases.ui.takeBack : phrases.ui.reply }}
      </button>
      <button v-if="comment.part && comment.status === 'open'" type="button" class="flex items-center gap-1.5 rounded-full px-3 py-1 text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="review.remove(comment)"><EyeOff :size="14" :stroke-width="2" aria-hidden="true" />{{ phrases.ui.leaveOut }}</button>
    </div>
  </div>
</template>

<style scoped>
.later { opacity: 0; }
.later.here { opacity: 1; animation: arrive 0.4s var(--ease-out-soft) both; }
@keyframes arrive { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) {
  .later.here { animation: none; }
}
</style>
