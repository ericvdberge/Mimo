<script setup lang="ts">
import { Check } from '@lucide/vue'
import type { ReviewArtifact } from '~/types/artifact'

const props = defineProps<{ artifact: ReviewArtifact; expanded: boolean; settled: boolean }>()

const phrases = usePhrases()
const comments = computed(() => props.artifact.data.comments)
const fixed = computed(() => comments.value.filter(c => c.reply).length)
const name = (path: string) => path.split('/').at(-1)
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="flex items-baseline justify-between gap-4 px-3 pt-1">
      <p class="text-[24px] tracking-[-0.03em]">{{ phrases.remarks(comments.length) }}</p>
      <p class="text-[13px] text-soft">{{ phrases.fixedOf(fixed, comments.length) }}</p>
    </div>

    <ol class="well scroll-quiet min-h-0 flex-1 overflow-y-auto px-3" tabindex="0" :aria-label="phrases.ui.remarks">
      <li v-for="(comment, i) in comments" :key="i" class="border-line py-4 not-last:border-b">
        <div class="flex items-center gap-3">
          <p class="min-w-0 flex-1 truncate font-mono text-[12px] text-soft" :title="comment.file">{{ name(comment.file) }}:{{ comment.line }}</p>
          <span class="shrink-0 rounded-full px-2.5 py-0.5 text-[12px]" :class="comment.reply ? 'bg-sage-mist text-sage' : 'bg-mist text-violet'">
            {{ comment.reply ? phrases.ui.fixed : phrases.ui.open }}
          </span>
        </div>
        <pre v-if="comment.code" class="scroll-quiet mt-2 overflow-x-auto rounded-xl bg-ink/[0.045] px-3 py-2 font-mono text-[12px] leading-[1.55]">{{ comment.code }}</pre>
        <p class="mt-2.5 text-[14.5px] leading-snug">{{ comment.text }}</p>
        <p
          v-if="comment.reply"
          class="reply mt-2.5 flex gap-2.5 text-[14px] leading-snug text-soft"
          :class="settled && 'here'"
          :style="{ transitionDelay: `${250 + i * 180}ms` }"
        >
          <span class="grid size-[18px] shrink-0 place-items-center rounded-full bg-sage-mist text-sage" aria-hidden="true">
            <Check :size="11" :stroke-width="2.75" />
          </span>
          {{ comment.reply }}
        </p>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.reply { opacity: 0; transform: translateY(4px); transition: opacity 0.4s ease-out, transform 0.4s var(--ease-out-soft); }
.reply.here { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .reply { transition: none; } }
</style>
