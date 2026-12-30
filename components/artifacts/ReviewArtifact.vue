<script setup lang="ts">
import { CircleCheck, ExternalLink, FileCode, LoaderCircle, MessageSquareShare, TriangleAlert } from '@lucide/vue'
import type { ReviewArtifact } from '#shared/artifact'
import { type Ending, outgoing } from '#shared/review'
import { ENDING_ICONS } from '~/composables/artifacts/icons'

const props = defineProps<{ artifact: ReviewArtifact; expanded: boolean; settled: boolean }>()

const phrases = usePhrases()
const comments = computed(() => props.artifact.data.comments)
const fixed = computed(() => comments.value.filter(comment => comment.status === 'fixed').length)
const name = (path: string) => path.split('/').at(-1)

// At the end of a walk ------------------------------------------------------
const store = useWalkStore()
const workspace = useWorkspaceStore()
const { openPart } = useWalk()
const { finishReview } = useCompanion()
const walk = computed(() => (props.artifact.data.walk ? store.walks[props.artifact.data.walk] : undefined))
const open = computed(() => comments.value.filter(comment => comment.status === 'open'))
/** What still needs you comes first there. */
const listed = computed(() => (walk.value ? comments.value.toSorted((a, b) => Number(a.status === 'fixed') - Number(b.status === 'fixed')) : comments.value))
const unsent = computed(() => outgoing(comments.value).length)
/** Once you have said it, only something new is a reason to say it again. */
const offers = (ending: Ending) => walk.value!.ending !== ending || unsent.value > 0
const hint = computed(() => {
  const { ending, problem } = walk.value!
  if (problem) return { icon: TriangleAlert, text: problem }
  if (ending && !unsent.value) return { icon: ENDING_ICONS[ending], text: phrases.value.ended[ending] }
  return { icon: MessageSquareShare, text: phrases.value.goesAlong(unsent.value) }
})
const ENDING_LOOK: Record<Ending, { label: 'approve' | 'waitForAuthor'; look: string }> = {
  wait: { label: 'waitForAuthor', look: 'bg-mist text-violet hover:bg-lavender/40' },
  approve: { label: 'approve', look: 'bg-violet text-white hover:bg-[#604d9e]' },
}
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="flex items-center justify-between gap-4 px-3 pt-1">
      <p class="text-[24px] tracking-[-0.03em]">{{ walk ? phrases.openOf(open.length) : phrases.remarks(comments.length) }}</p>
      <div class="flex items-center gap-4 text-[13px] text-soft">
        <ReviewQueue />
        <p v-if="comments.length">{{ phrases.fixedOf(fixed, comments.length) }}</p>
      </div>
    </div>

    <ol class="well scroll-quiet min-h-0 flex-1 overflow-y-auto px-3" tabindex="0" :aria-label="phrases.ui.remarks">
      <li v-for="(comment, i) in listed" :key="comment.id" class="border-line py-4 not-last:border-b">
        <ReviewThread :comment="comment" :settled="settled" :delay="250 + i * 180">
          <button v-if="comment.part" type="button" class="-ml-2 flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[13px] text-violet transition-colors hover:bg-mist" :title="comment.file" @click="openPart(comment.part, comment.id)">
            <FileCode class="shrink-0" :size="14" :stroke-width="2" aria-hidden="true" /><span class="truncate">{{ phrases.partAt(comment.part.id, name(comment.file)!, comment.line) }}</span>
          </button>
          <p v-else class="truncate font-mono text-[12px] text-soft" :title="comment.file">{{ name(comment.file) }}:{{ comment.line }}</p>
          <template v-if="comment.code" #code>
            <pre class="scroll-quiet mt-2 overflow-x-auto rounded-xl bg-ink/[0.045] px-3 py-2 font-mono text-[12px] leading-[1.55]">{{ comment.code }}</pre>
          </template>
        </ReviewThread>
      </li>
      <li v-if="walk && !comments.length" class="flex h-full flex-col items-center justify-center gap-2.5 text-[14px] text-soft"><CircleCheck class="text-sage" :size="30" :stroke-width="1.75" aria-hidden="true" />{{ phrases.ui.nothingLeft }}</li>
    </ol>

    <div v-if="walk?.pull" class="flex flex-col gap-2 px-3 pb-1 text-[13px] text-soft">
      <p class="flex gap-2" :class="walk.problem && 'text-rose'" :role="walk.problem ? 'alert' : undefined">
        <component :is="hint.icon" class="mt-0.5 shrink-0" :size="15" :stroke-width="2" aria-hidden="true" />
        <span class="scroll-quiet max-h-14 min-w-0 overflow-y-auto">{{ hint.text }}</span>
      </p>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <a v-if="walk.sent" :href="walk.sent" target="_blank" rel="noopener" class="mr-auto -ml-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-violet transition-colors hover:bg-mist"><ExternalLink :size="15" :stroke-width="2" aria-hidden="true" />{{ phrases.ui.seeIt }}</a>
        <template v-for="({ label, look }, ending) in ENDING_LOOK" :key="ending">
          <button v-if="offers(ending)" type="button" class="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors disabled:opacity-40" :class="look" :disabled="workspace.busy" @click="finishReview(walk.id, ending)">
            <LoaderCircle v-if="walk.finishing === ending" class="animate-spin motion-reduce:animate-none" :size="15" :stroke-width="2" aria-hidden="true" />
            <component :is="ENDING_ICONS[ending]" v-else :size="15" :stroke-width="2" aria-hidden="true" />
            {{ walk.finishing === ending ? phrases.ui.sending : phrases.ui[label] }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
