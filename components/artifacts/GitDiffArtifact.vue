<script setup lang="ts">
import { Check, Copy, Plus } from '@lucide/vue'
import type { DiffSpot, GitDiffArtifact, ReviewComment } from '#shared/artifact'
import type { DiffLine } from '~/composables/artifacts/diff'
import { findSpot, followSpot, parseUnifiedDiff, spotOf } from '~/composables/artifacts/diff'

const props = defineProps<{ artifact: GitDiffArtifact; expanded: boolean; settled: boolean }>()

const files = computed(() => parseUnifiedDiff(props.artifact.data.patch))
/** By name, so you keep looking at the same file when Mimo adds another one. */
const chosen = ref(files.value[0]?.path)
const file = computed(() => files.value.find(({ path }) => path === chosen.value) ?? files.value[0])
const totals = computed(() => files.value.reduce((sum, f) => ({ added: sum.added + f.added, removed: sum.removed + f.removed }), { added: 0, removed: 0 }))
const name = (path: string) => path.split('/').at(-1)

const code = useTemplateRef<HTMLElement>('code')
watch(() => file.value?.path, () => code.value?.scrollTo({ top: 0, left: 0 }))

const phrases = usePhrases()
const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.artifact.data.patch)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1600)
  } catch {
    copied.value = false
  }
}

// Comments ----------------------------------------------------------------
const review = useReviewStore()
const artifacts = useArtifactsStore()
const { takeOut } = useArtifacts()

const list = computed(() => review.reviewOf(props.artifact))
const comments = computed(() => list.value?.data.comments ?? [])
const fixed = computed(() => comments.value.filter(comment => comment.status === 'fixed').length)
/** The comments under each line of this file. */
const threads = computed(() => {
  const under = new Map<DiffLine, ReviewComment[]>()
  for (const comment of comments.value) {
    const line = file.value?.path === comment.file && findSpot(file.value, comment)?.line
    if (line) under.set(line, [...(under.get(line) ?? []), comment])
  }
  return under
})

/** What you are writing. It stays with its line when Mimo changes the code in the meantime. */
const writing = ref<DiffSpot | null>(null)
const draft = ref('')
const writingAt = computed(() => (writing.value && writing.value.file === file.value?.path ? findSpot(file.value, writing.value)?.line : undefined))
watch(files, () => writing.value && followSpot(files.value, writing.value))

function write(line: DiffLine) {
  writing.value = spotOf(file.value!, line)
}
function place(text: string) {
  review.place(props.artifact, writing.value!, text)
  draft.value = ''
  writing.value = null
}

/** One line number is in the tab order. From there the arrow keys go up and down. */
const current = ref(0)
const lines = computed(() => new Map(file.value?.hunks.flatMap(hunk => hunk.lines).map((line, i) => [line, i])))
watch(() => lines.value.size, (size) => { current.value = Math.min(current.value, Math.max(0, size - 1)) })
function onArrow(event: KeyboardEvent, step: number) {
  const buttons = code.value?.querySelectorAll<HTMLButtonElement>('button.gutter')
  const next = buttons?.[current.value + step]
  if (!next) return
  event.preventDefault()
  current.value += step
  next.focus()
}
</script>

<template>
  <div class="flex h-full flex-col gap-2">
    <div class="flex items-center gap-1 pl-1">
      <div class="scroll-quiet flex min-w-0 flex-1 gap-1 overflow-x-auto pr-5 [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)]" role="tablist" :aria-label="phrases.ui.changedFiles">
        <button
          v-for="item in files"
          :key="item.path"
          type="button"
          role="tab"
          :aria-selected="item === file"
          :title="item.path"
          class="flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[13px] transition-colors"
          :class="item === file ? 'bg-mist text-violet' : 'text-soft hover:bg-ink/5 hover:text-ink'"
          @click="chosen = item.path"
        >
          {{ name(item.path) }}
          <span v-if="item.isNew" class="text-[12px] text-sage">{{ phrases.ui.newFile }}</span>
        </button>
      </div>
      <p class="shrink-0 px-1 font-mono text-[12px] tabular-nums">
        <span class="text-sage">+{{ totals.added }}</span>&nbsp;<span class="text-rose">&minus;{{ totals.removed }}</span>
      </p>
      <IconButton size="sm" :icon="copied ? Check : Copy" :label="copied ? phrases.ui.copied : phrases.ui.copy" @click="copy" />
    </div>

    <div ref="code" class="well scroll-quiet @container min-h-0 flex-1 overflow-auto py-2 font-mono text-[12.5px] leading-[21px]" tabindex="0" :aria-label="file?.path">
      <p v-if="!file" class="grid h-full place-items-center px-6 text-center font-sans text-[14px] text-soft">{{ phrases.ui.noChanges }}</p>
      <div v-else class="w-max min-w-full">
        <section v-for="(hunk, h) in file.hunks" :key="h" :class="{ 'mt-3': h > 0 }">
          <p v-if="hunk.header" class="sticky left-0 w-fit px-4 pb-1 text-[12px] text-faint">{{ hunk.header }}</p>
          <template v-for="(line, i) in hunk.lines" :key="i">
            <div class="line flex" :class="line.kind">
              <button
                type="button"
                class="gutter relative flex shrink-0 text-faint tabular-nums"
                :tabindex="lines.get(line) === current ? 0 : -1"
                :aria-label="phrases.ui.remarkOn((line.newNumber ?? line.oldNumber)!)"
                @click="write(line)"
                @focus="current = lines.get(line)!"
                @keydown.up="onArrow($event, -1)"
                @keydown.down="onArrow($event, 1)"
              >
                <span class="w-9 text-right">{{ line.oldNumber }}</span>
                <span class="w-8 text-right">{{ line.newNumber }}</span>
                <span class="plus absolute top-px left-1.5 grid size-[19px] place-items-center rounded-md bg-violet text-white" aria-hidden="true"><Plus :size="13" :stroke-width="2.5" /></span>
              </button>
              <span class="sign w-7 shrink-0 text-center select-none" aria-hidden="true">{{ line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : '' }}</span>
              <code class="pr-6 font-mono whitespace-pre">{{ line.text || ' ' }}</code>
            </div>
            <!-- As wide as what you can see, also when the code runs on past it. -->
            <div v-if="threads.has(line) || writingAt === line" class="sticky left-0 w-[100cqw] space-y-2 px-3 py-2 font-sans">
              <ReviewThread v-for="comment in threads.get(line)" :key="comment.id" :comment="comment" settled class="card">
                <p class="text-[13px] text-soft">{{ phrases.ui.remarkOn(comment.line) }}</p>
              </ReviewThread>
              <RemarkField
                v-if="writingAt === line"
                v-model="draft"
                class="card"
                :label="phrases.ui.remarkOn(writing!.line)"
                :placeholder="phrases.ui.remarkField"
                @submit="place"
                @cancel="writing = null"
              />
            </div>
          </template>
        </section>
      </div>
    </div>

    <div class="flex min-h-7 items-center gap-4 px-3 text-[13px] text-soft">
      <template v-if="comments.length">
        <p>{{ phrases.remarks(comments.length) }}, {{ phrases.fixedOf(fixed, comments.length).toLowerCase() }}</p>
        <ReviewQueue />
        <button v-if="list && !artifacts.panel(list.id)" type="button" class="ml-auto shrink-0 rounded-full px-3 py-1 text-violet transition-colors hover:bg-mist" @click="takeOut(list.id)">{{ phrases.ui.seeRemarks }}</button>
      </template>
      <p v-else-if="file">{{ phrases.ui.remarkHint }}</p>
    </div>
  </div>
</template>

<style scoped>
.card { max-width: 620px; border-radius: 14px; background: var(--color-paper); padding: 12px 14px; box-shadow: 0 0 0 1px rgb(84 66 104 / 0.09), 0 2px 8px -3px rgb(84 66 104 / 0.14); }
.plus { opacity: 0; transition: opacity 0.12s; }
.line:hover .plus, .gutter:focus-visible .plus { opacity: 1; }
.line.add { background: rgb(79 138 98 / 0.12); }
.line.add .sign { color: var(--color-sage); }
.line.remove { background: rgb(180 86 79 / 0.1); }
.line.remove .sign { color: var(--color-rose); }
.line.remove code { color: var(--color-soft); }
</style>
