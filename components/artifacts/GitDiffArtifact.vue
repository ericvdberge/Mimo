<script setup lang="ts">
import { Check, Code, Copy, Eye, Plus } from '@lucide/vue'
import type { DiffSpot, GitDiffArtifact, ReviewComment } from '#shared/artifact'
import type { DiffLine } from '#shared/diff'
import { findSpot, followSpot, isMarkdown, parseUnifiedDiff, spotOf } from '#shared/diff'
import type { Stretch } from '~/composables/gestures/HandPointer'

const props = defineProps<{ artifact: GitDiffArtifact; expanded: boolean; settled: boolean }>()

const files = computed(() => parseUnifiedDiff(props.artifact.data.patch))
/** By name, so you keep looking at the same file when Mimo adds another one. */
const chosen = ref(files.value[0]?.path)
const file = computed(() => files.value.find(({ path }) => path === chosen.value) ?? files.value[0])
const totals = computed(() => files.value.reduce((sum, f) => ({ added: sum.added + f.added, removed: sum.removed + f.removed }), { added: 0, removed: 0 }))
const name = (path: string) => path.split('/').at(-1)

const code = useTemplateRef<HTMLElement>('code')
watch(() => file.value?.path, () => code.value?.scrollTo({ top: 0, left: 0 }))

/** How large the code is. Two hands in front of the camera change it, around the point between them. */
const zoom = ref(1)
function onStretch(event: CustomEvent<Stretch>) {
  event.preventDefault()
  const box = code.value!
  const { factor, x, y } = event.detail
  const next = Math.min(3, Math.max(1, zoom.value * factor))
  const by = next / zoom.value
  const { left, top } = box.getBoundingClientRect()
  const to = { left: (box.scrollLeft + x - left) * by - (x - left), top: (box.scrollTop + y - top) * by - (y - top) }
  zoom.value = next
  void nextTick(() => box.scrollTo(to))
}

const phrases = usePhrases()
const copied = ref(false)
async function copy() {
  try {
    await navigator.clipboard.writeText(props.artifact.data.patch.replace(/^~/gm, ' '))
    copied.value = true
    setTimeout(() => { copied.value = false }, 1600)
  } catch {
    copied.value = false
  }
}

// Comments ----------------------------------------------------------------
const review = useReviewStore()
const artifacts = useArtifactsStore()
const workspace = useWorkspaceStore()
const { takeOut } = useArtifacts()

const list = computed(() => review.reviewOf(props.artifact))
const comments = computed(() => review.commentsOn(props.artifact))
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
function place(text: string, keep = false) {
  review.place(props.artifact, writing.value!, text, keep)
  draft.value = ''
  writing.value = null
}

/** Keeps the comment you are looking at where it is on screen, also when lines come in above it. */
watch(files, () => {
  const box = code.value
  if (!box) return
  const top = box.getBoundingClientRect().top
  const at = (id: string) => box.querySelector(`[data-comment="${id}"]`)?.getBoundingClientRect().top
  const anchor = comments.value.map(({ id }) => ({ id, y: at(id) })).find(({ y }) => y !== undefined && y > top - 200 && y < top + box.clientHeight)
  if (anchor) void nextTick(() => { box.scrollTop += (at(anchor.id) ?? anchor.y!) - anchor.y! })
})

// Markdown ------------------------------------------------------------------
const MarkdownPreview = defineAsyncComponent(() => import('./MarkdownPreview.vue'))
/** Which way you chose to see each file. */
const views = reactive(new Map<string, 'page' | 'lines'>())
/** With nothing left of a file, or nothing in it, there is no page to see. */
const hasPage = computed(() => !!file.value && isMarkdown(file.value.path) && file.value.hunks.some(hunk => hunk.lines.some(line => line.kind !== 'remove')))
/** Markdown opens as a page, unless there is something to read at its lines. */
const asPage = computed(() => hasPage.value && (views.get(file.value!.path) ?? (threads.value.size ? 'lines' : 'page')) === 'page')
/** Waits for the one before it, so the last answer is also the newest. */
let ticking: Promise<unknown> = Promise.resolve()
function tick(line: number, done: boolean, undo: () => void) {
  const { path } = file.value!
  ticking = ticking.then(() => review.tick(props.artifact, path, line, done)).catch(() => {
    undo()
    workspace.say(phrases.value.failed)
  })
}
function toggleView() {
  views.set(file.value!.path, asPage.value ? 'lines' : 'page')
  code.value?.scrollTo({ top: 0, left: 0 })
}

// One part of a walk --------------------------------------------------------
const walks = useWalkStore()
const { finishPart } = useWalk()
const part = computed(() => walks.partOf(props.artifact.data.part))
const seen = computed(() => !!props.artifact.data.part && walks.isSeen(props.artifact.data.part))
const canSend = computed(() => !!part.value && !!walks.walks[props.artifact.data.part!.walk]?.pull)
/** What Mimo changed here since you last ticked it off. */
const fresh = computed(() => new Set(part.value && walks.walks[props.artifact.data.part!.walk]?.fresh[part.value.id]))
const isFresh = (line: DiffLine) => line.kind === 'add' && fresh.value.has(`${file.value!.path}: ${line.text.trim()}`)
const freshCount = computed(() => fresh.value.size)

/** Brings something in this part into view, in whichever file it is. */
async function goTo(path: string, selector: string) {
  chosen.value = path
  views.set(path, 'lines')
  await nextTick()
  // The file may just have been switched, which scrolls to the top first.
  await nextTick()
  code.value?.querySelector(selector)?.scrollIntoView({ block: 'center' })
}
const goToFresh = () => goTo([...fresh.value][0]!.split(': ')[0]!, '.line.fresh')
watch(() => [walks.target, props.settled] as const, ([target, settled]) => {
  const comment = settled && comments.value.find(({ id }) => id === target)
  if (!comment) return
  walks.target = null
  void goTo(comment.file, `[data-comment="${comment.id}"]`)
}, { immediate: true, flush: 'post' })

/** The files that still have something open in them. */
const marked = computed(() => new Set(part.value && comments.value.filter(({ status }) => status === 'open').map(({ file }) => file)))
/** Why there are no lines to see. */
const emptiness = computed(() => {
  if (!file.value || file.value.hunks.length) return ''
  const unread = part.value?.unread[file.value.path]
  if (unread?.why === 'generated') return phrases.value.generated(unread.added, unread.removed)
  if (unread) return phrases.value.ui.binary
  return file.value.from ? phrases.value.moved(file.value.from) : phrases.value.ui.noLines
})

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
          <span v-if="marked.has(item.path)" class="size-1.5 rounded-full bg-honey" aria-hidden="true" />
          <span v-if="item.isNew" class="text-[12px] text-sage">{{ phrases.ui.newFile }}</span>
        </button>
      </div>
      <button v-if="zoom > 1" type="button" class="shrink-0 rounded-full px-2.5 py-1 text-[12.5px] text-violet tabular-nums transition-colors hover:bg-mist" :aria-label="phrases.ui.actualSize" :title="phrases.ui.actualSize" @click="zoom = 1">{{ Math.round(zoom * 100) }}%</button>
      <p class="shrink-0 px-1 font-mono text-[12px] tabular-nums">
        <span class="text-sage">+{{ totals.added }}</span>&nbsp;<span class="text-rose">&minus;{{ totals.removed }}</span>
      </p>
      <IconButton v-if="hasPage" size="sm" :icon="asPage ? Code : Eye" :label="asPage ? phrases.ui.asLines : phrases.ui.asPage" @click="toggleView" />
      <IconButton size="sm" :icon="copied ? Check : Copy" :label="copied ? phrases.ui.copied : phrases.ui.copy" @click="copy" />
    </div>

    <div ref="code" class="well scroll-quiet @container min-h-0 flex-1 overflow-auto py-2 font-mono text-[12.5px] leading-[21px]" tabindex="0" :aria-label="file?.path" @stretch="onStretch">
      <p v-if="!file" class="grid h-full place-items-center px-6 text-center font-sans text-[14px] text-soft">{{ phrases.ui.noChanges }}</p>
      <p v-else-if="emptiness" class="grid h-full place-items-center px-6 text-center font-sans text-[14px] text-balance text-soft">{{ emptiness }}</p>
      <MarkdownPreview v-else-if="asPage" :key="file.path" :file="file" :project="artifact.project" :walk="artifact.data.part?.walk" :fixed="!!part && !walks.walks[artifact.data.part!.walk]?.live" :style="{ zoom }" @tick="tick" />
      <div v-else class="w-max min-w-full" :style="{ zoom, '--zoom': zoom }">
        <p v-if="file.from" class="sticky left-0 w-fit px-4 pb-2 font-sans text-[13px] text-soft">{{ phrases.moved(file.from) }}</p>
        <section v-for="(hunk, h) in file.hunks" :key="h" :class="{ 'mt-3': h > 0 && !hunk.follows }">
          <p v-if="hunk.header && !hunk.follows" class="sticky left-0 w-fit px-4 pb-1 text-[12px] text-faint">{{ hunk.header }}</p>
          <template v-for="(line, i) in hunk.lines" :key="i">
            <div class="line flex" :class="[line.kind, isFresh(line) && 'fresh']" data-aim>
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
            <div v-if="threads.has(line) || writingAt === line" class="sticky left-0 w-[calc(100cqw/var(--zoom))] space-y-2 px-3 py-2 font-sans">
              <ReviewThread v-for="comment in threads.get(line)" :key="comment.id" :comment="comment" settled class="card" :data-comment="comment.id">
                <p class="text-[13px] text-soft">{{ phrases.ui.remarkOn(comment.line) }}</p>
              </ReviewThread>
              <RemarkField
                v-if="writingAt === line"
                v-model="draft"
                class="card"
                :label="phrases.ui.remarkOn(writing!.line)"
                :placeholder="phrases.ui.remarkField"
                :keepable="canSend"
                @submit="place($event)"
                @keep="place($event, true)"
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
        <button v-if="freshCount" type="button" class="shrink-0 rounded-full bg-sage-mist px-3 py-1 text-sage" @click="goToFresh">{{ phrases.newLines(freshCount) }}</button>
        <button v-if="!part && list && !artifacts.panel(list.id)" type="button" class="ml-auto shrink-0 rounded-full px-3 py-1 text-violet transition-colors hover:bg-mist" @click="takeOut(list.id)">{{ phrases.ui.seeRemarks }}</button>
      </template>
      <p v-else-if="file">{{ asPage ? phrases.pageHint(file.removed, file.isNew) : part ? phrases.ui.partHint : phrases.ui.remarkHint }}</p>
      <button v-if="part" type="button" class="ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors" :class="seen ? 'bg-sage-mist text-sage' : 'bg-violet text-white'" :aria-pressed="seen" @click="finishPart(artifact)"><Check :size="14" :stroke-width="2.5" />{{ phrases.ui.seen }}</button>
    </div>
  </div>
</template>

<style scoped>
.card { max-width: 620px; border-radius: 14px; background: var(--color-paper); padding: 12px 14px; box-shadow: 0 0 0 1px rgb(84 66 104 / 0.09), 0 2px 8px -3px rgb(84 66 104 / 0.14); }
.plus { opacity: 0; transition: opacity 0.12s; }
.line:hover .plus, .line[data-aimed] .plus, .gutter:focus-visible .plus { opacity: 1; }
.line.add { background: rgb(79 138 98 / 0.12); }
.line.add .sign { color: var(--color-sage); }
.line.remove { background: rgb(180 86 79 / 0.1); }
.line.remove .sign { color: var(--color-rose); }
.line.remove code { color: var(--color-soft); }
.line[data-aimed] { outline: none; background: var(--color-mist); }
.line.fresh { box-shadow: inset 3px 0 0 var(--color-sage); background: rgb(79 138 98 / 0.2); animation: fresh 2.6s ease-out; }
@keyframes fresh { from { background: rgb(79 138 98 / 0.5); } }
@media (prefers-reduced-motion: reduce) { .line.fresh { animation: none; } }
</style>
