<script setup lang="ts">
import { ExternalLink } from '@lucide/vue'
import type { ReviewArtifact } from '#shared/artifact'
import type { Ending } from '#shared/review'

const props = defineProps<{ artifact: ReviewArtifact; expanded: boolean; settled: boolean }>()

const phrases = usePhrases()
const comments = computed(() => props.artifact.data.comments)
const fixed = computed(() => comments.value.filter(comment => comment.status === 'fixed').length)
const name = (path: string) => path.split('/').at(-1)

// At the end of a walk ------------------------------------------------------
const store = useWalkStore()
const { openPart, send } = useWalk()
const walk = computed(() => (props.artifact.data.walk ? store.walks[props.artifact.data.walk] : undefined))
const open = computed(() => comments.value.filter(comment => comment.status === 'open'))
/** What still needs you comes first there. */
const listed = computed(() => (walk.value ? comments.value.toSorted((a, b) => Number(a.status === 'fixed') - Number(b.status === 'fixed')) : comments.value))
const unsent = computed(() => open.value.filter(comment => !comment.sent))

/** A sample shows what you could do, though nothing goes anywhere. */
const canSend = computed(() => !!walk.value?.pull && (walk.value.pull.canSend || walk.value.isDemo))
/** A draft is ended over there, and GitHub does not take a second review next to it. */
const canJudge = computed(() => canSend.value && !walk.value!.pull!.own && walk.value!.ending !== 'draft')
/** Once you have said it, only something new is a reason to say it again. */
const offers = (ending: Ending) => canJudge.value && (walk.value!.ending !== ending || unsent.value.length > 0)
const canDraft = computed(() => canSend.value && walk.value!.pull!.host === 'github' && unsent.value.length > 0)
const hint = computed(() => {
  const { pull, ending } = walk.value!
  if (!canSend.value) return phrases.value.needsLogin(pull!.host)
  if (ending && !unsent.value.length) return phrases.value.ended[ending]
  if (pull!.own) return phrases.value.ownPull
  if (!canJudge.value) return phrases.value.ended.draft
  return [phrases.value.goesAlong(unsent.value.length), pull!.host === 'github' && phrases.value.waitIsChanges].filter(Boolean).join(' ')
})

const sending = ref<Ending | null>(null)
/** What went wrong, if it did not work. */
const problem = ref('')
async function finish(ending: Ending) {
  sending.value = ending
  problem.value = ''
  try {
    await send(walk.value!.id, ending, unsent.value)
  } catch (error) {
    problem.value = error instanceof Error ? error.message : String(error)
  } finally {
    sending.value = null
  }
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
          <button v-if="comment.part" type="button" class="-ml-2 block max-w-full truncate rounded-full px-2 py-0.5 text-[13px] text-violet transition-colors hover:bg-mist" :title="comment.file" @click="openPart(comment.part, comment.id)">
            {{ phrases.partAt(comment.part.id, name(comment.file)!, comment.line) }}
          </button>
          <p v-else class="truncate font-mono text-[12px] text-soft" :title="comment.file">{{ name(comment.file) }}:{{ comment.line }}</p>
          <template v-if="comment.code" #code>
            <pre class="scroll-quiet mt-2 overflow-x-auto rounded-xl bg-ink/[0.045] px-3 py-2 font-mono text-[12px] leading-[1.55]">{{ comment.code }}</pre>
          </template>
        </ReviewThread>
      </li>
      <li v-if="walk && !comments.length" class="grid h-full place-items-center text-[14px] text-soft">{{ phrases.ui.nothingLeft }}</li>
    </ol>

    <div v-if="walk?.pull" class="flex flex-col gap-2 px-3 pb-1 text-[13px] text-soft">
      <p v-if="problem" class="scroll-quiet max-h-14 overflow-y-auto text-rose" role="alert">{{ problem }}</p>
      <p v-else>{{ hint }}</p>
      <div class="flex flex-wrap items-center justify-end gap-2 empty:hidden">
        <a v-if="walk.sent" :href="walk.sent" target="_blank" rel="noopener" class="mr-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-violet transition-colors hover:bg-mist">{{ phrases.seeAt(walk.pull.host) }}<ExternalLink :size="14" :stroke-width="2" /></a>
        <button v-if="canDraft" type="button" class="rounded-full px-3 py-1.5 transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-40" :disabled="!!sending" @click="finish('draft')">{{ sending === 'draft' ? phrases.ui.sending : phrases.ui.asDraft }}</button>
        <button v-if="offers('wait')" type="button" class="rounded-full bg-mist px-3.5 py-1.5 text-violet transition-colors hover:bg-lavender/40 disabled:opacity-40" :disabled="!!sending" @click="finish('wait')">{{ sending === 'wait' ? phrases.ui.sending : phrases.ui.waitForAuthor }}</button>
        <button v-if="offers('approve')" type="button" class="rounded-full bg-violet px-3.5 py-1.5 text-white transition-opacity disabled:opacity-40" :disabled="!!sending" @click="finish('approve')">{{ sending === 'approve' ? phrases.ui.sending : phrases.ui.approve }}</button>
      </div>
    </div>
  </div>
</template>
