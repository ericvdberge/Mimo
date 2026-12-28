<script setup lang="ts">
import type { ReviewArtifact } from '~/types/artifact'

const props = defineProps<{ artifact: ReviewArtifact; expanded: boolean; settled: boolean }>()

const phrases = usePhrases()
const comments = computed(() => props.artifact.data.comments)
const fixed = computed(() => comments.value.filter(comment => comment.status === 'fixed').length)
const name = (path: string) => path.split('/').at(-1)
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="flex items-center justify-between gap-4 px-3 pt-1">
      <p class="text-[24px] tracking-[-0.03em]">{{ phrases.remarks(comments.length) }}</p>
      <div class="flex items-center gap-4 text-[13px] text-soft">
        <ReviewQueue />
        <p v-if="comments.length">{{ phrases.fixedOf(fixed, comments.length) }}</p>
      </div>
    </div>

    <ol class="well scroll-quiet min-h-0 flex-1 overflow-y-auto px-3" tabindex="0" :aria-label="phrases.ui.remarks">
      <li v-for="(comment, i) in comments" :key="comment.id" class="border-line py-4 not-last:border-b">
        <ReviewThread :comment="comment" :settled="settled" :delay="250 + i * 180">
          <p class="truncate font-mono text-[12px] text-soft" :title="comment.file">{{ name(comment.file) }}:{{ comment.line }}</p>
          <template v-if="comment.code" #code>
            <pre class="scroll-quiet mt-2 overflow-x-auto rounded-xl bg-ink/[0.045] px-3 py-2 font-mono text-[12px] leading-[1.55]">{{ comment.code }}</pre>
          </template>
        </ReviewThread>
      </li>
    </ol>
  </div>
</template>
