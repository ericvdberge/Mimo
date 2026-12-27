<script setup lang="ts">
import { Check, Copy } from '@lucide/vue'
import type { GitDiffArtifact } from '~/types/artifact'

const props = defineProps<{ artifact: GitDiffArtifact; expanded: boolean; settled: boolean }>()

const files = computed(() => parseUnifiedDiff(props.artifact.data.patch))
const selected = ref(0)
const file = computed(() => files.value[selected.value])
const totals = computed(() => files.value.reduce((sum, f) => ({ added: sum.added + f.added, removed: sum.removed + f.removed }), { added: 0, removed: 0 }))
const name = (path: string) => path.split('/').at(-1)

const code = useTemplateRef<HTMLElement>('code')
watch(selected, () => code.value?.scrollTo({ top: 0, left: 0 }))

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
</script>

<template>
  <div class="flex h-full flex-col gap-2">
    <div class="flex items-center gap-1 pl-1">
      <div class="scroll-quiet flex min-w-0 flex-1 gap-1 overflow-x-auto pr-5 [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)]" role="tablist" :aria-label="phrases.ui.changedFiles">
        <button
          v-for="(item, i) in files"
          :key="item.path"
          type="button"
          role="tab"
          :aria-selected="i === selected"
          :title="item.path"
          class="flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[13px] transition-colors"
          :class="i === selected ? 'bg-mist text-violet' : 'text-soft hover:bg-ink/5 hover:text-ink'"
          @click="selected = i"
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

    <div ref="code" class="well scroll-quiet min-h-0 flex-1 overflow-auto py-2 font-mono text-[12.5px] leading-[21px]" tabindex="0" :aria-label="file?.path">
      <div class="w-max min-w-full">
        <section v-for="(hunk, h) in file?.hunks" :key="h" :class="{ 'mt-3': h > 0 }">
          <p v-if="hunk.header" class="sticky left-0 w-fit px-4 pb-1 text-[12px] text-faint">{{ hunk.header }}</p>
          <div v-for="(line, i) in hunk.lines" :key="i" class="line flex" :class="line.kind">
            <span class="w-9 shrink-0 text-right text-faint tabular-nums select-none">{{ line.oldNumber }}</span>
            <span class="w-8 shrink-0 text-right text-faint tabular-nums select-none">{{ line.newNumber }}</span>
            <span class="sign w-7 shrink-0 text-center select-none" aria-hidden="true">{{ line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : '' }}</span>
            <code class="pr-6 font-mono whitespace-pre">{{ line.text || ' ' }}</code>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.line.add { background: rgb(79 138 98 / 0.12); }
.line.add .sign { color: var(--color-sage); }
.line.remove { background: rgb(180 86 79 / 0.1); }
.line.remove .sign { color: var(--color-rose); }
.line.remove code { color: var(--color-soft); }
</style>
