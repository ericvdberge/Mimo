<script setup lang="ts">
import { ArrowRight, Check, TriangleAlert } from '@lucide/vue'
import type { PartsArtifact } from '#shared/artifact'
import type { Focus } from '#shared/review'

/** A set of changes as a handful of functional parts, instead of a list of files. */
const props = defineProps<{ artifact: PartsArtifact; expanded: boolean; settled: boolean }>()

const phrases = usePhrases()
const artifacts = useArtifactsStore()
const store = useWalkStore()
const { openPart, showRest } = useWalk()

const LOOK: Record<Focus, { chip: string; block: string }> = {
  3: { chip: 'bg-violet text-white', block: 'bg-violet' },
  2: { chip: 'bg-mist text-violet', block: 'bg-lavender' },
  1: { chip: 'bg-ink/6 text-soft', block: 'bg-ink/20' },
}

const walk = computed(() => store.walks[props.artifact.data.walk])
/** The parts, with how many files come before each and what Mimo still has open there. */
const rows = computed(() => {
  const rest = artifacts.byId.get(`comments-${props.artifact.data.walk}`)
  const comments = rest?.type === 'review' ? rest.data.comments : []
  let before = 0
  return walk.value?.parts.map((part) => {
    const row = { part, before, seen: walk.value!.seen.includes(part.id), open: comments.filter(comment => comment.part?.id === part.id && comment.status === 'open').length }
    before += part.files.length
    return row
  }) ?? []
})
</script>

<template>
  <div v-if="walk" class="@container flex h-full flex-col gap-2">
    <div class="flex items-baseline justify-between gap-4 px-3">
      <p class="truncate text-[18px] tracking-[-0.03em] @min-[400px]:text-[21px]">{{ phrases.sizeOf(walk.files, walk.parts.length) }}</p>
      <p class="shrink-0 text-[13px] text-soft tabular-nums">{{ phrases.seenOf(walk.seen.length, walk.parts.length) }}</p>
    </div>

    <ol class="well scroll-quiet min-h-0 flex-1 overflow-y-auto p-1.5" :aria-label="phrases.ui.parts">
      <li v-for="{ part, before, seen, open } in rows" :key="part.id">
        <button type="button" class="flex w-full items-center gap-3 rounded-[11px] px-2.5 py-[5px] text-left transition-colors hover:bg-mist" :title="part.goal" @click="openPart({ walk: walk.id, id: part.id })">
          <span class="grid size-7 shrink-0 place-items-center rounded-full text-[13.5px] font-medium transition-colors duration-300" :class="seen ? 'bg-sage text-white' : 'bg-mist text-violet'">
            <Check v-if="seen" :size="15" :stroke-width="3" :aria-label="phrases.ui.seen" /><template v-else>{{ part.id }}</template>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[15px] leading-tight font-medium">{{ part.title }}</span>
            <span class="mt-1.5 flex h-2 gap-1 overflow-hidden" :title="part.files.join('\n')" aria-hidden="true">
              <i
                v-for="(file, i) in part.files"
                :key="file"
                class="block h-2 w-4 min-w-1 rounded-[3px]"
                :class="[LOOK[part.focus].block, settled ? 'land' : 'opacity-0']"
                :style="{ animationDelay: `${Math.min(before + i, 40) * 34}ms` }"
              />
            </span>
          </span>
          <span v-if="open" class="flex shrink-0 items-center gap-1 text-[13px] text-honey tabular-nums" :title="phrases.openOf(open)"><TriangleAlert :size="16" :aria-label="phrases.openOf(open)" /></span>
          <span class="hidden shrink-0 rounded-full px-2.5 py-0.5 text-[12.5px] @min-[440px]:block" :class="LOOK[part.focus].chip">{{ phrases.ui.focus[part.focus] }}</span>
        </button>
      </li>
    </ol>

    <div class="flex items-center gap-4 px-3 text-[13px] text-soft">
      <p class="hidden min-w-0 flex-1 truncate @min-[530px]:block">{{ phrases.ui.partsHint }}</p>
      <button type="button" class="ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-violet transition-colors hover:bg-mist" @click="showRest(walk.id)">{{ phrases.ui.whatIsLeft }}<ArrowRight :size="14" :stroke-width="2" /></button>
    </div>
  </div>
</template>

<style scoped>
.land { animation: land 0.5s var(--ease-out-soft) both; }
@keyframes land { from { opacity: 0; transform: translate(60px, -26px) rotate(14deg) scale(1.5); } }
@media (prefers-reduced-motion: reduce) { .land { animation: none; } }
</style>
