<script setup lang="ts">
import { FolderInput, TriangleAlert } from '@lucide/vue'
import type { Color } from '#shared/desk'

/** What is ready in the copy of the Mimo in front of you, and what you do with it. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { nameOf } = useDesks()
const { work, clashes, pending, failed, take, sortOut, end, showChanges } = useTakeOver()

const files = computed(() => work.value?.files ?? [])
/** Throwing away work that is nowhere else takes a second press. */
const sure = ref(false)
watch(() => [workspace.popover, workspace.deskId], () => { sure.value = false })

const nameFor = (who: Color) => (who === 'green' ? phrases.value.ui.you : phrases.value.colors[who])
const short = (paths: string[]) => paths.map(path => path.split('/').at(-1)).join(', ')

function finish() {
  if (files.value.length && !sure.value) sure.value = true
  else void end()
}
</script>

<template>
  <div class="relative flex justify-center">
    <Transition name="pop">
      <section v-if="workspace.popover === 'take'" class="glass absolute bottom-11 z-10 w-[min(440px,calc(100vw-32px))] rounded-[24px] bg-paper/92 p-4" :aria-label="phrases.ui.takeOver">
        <p class="text-[15.5px]">{{ files.length ? phrases.ui.toTake(files.length) : phrases.nothingToTake }}</p>
        <template v-if="files.length">
          <ul class="well scroll-quiet mt-3 max-h-[min(200px,26vh)] overflow-y-auto px-3.5 py-2 font-mono text-[13px]" tabindex="0">
            <li v-for="file in files" :key="file.path" class="flex gap-3 py-0.5">
              <span class="min-w-0 flex-1 truncate" :title="file.path">{{ file.path }}</span>
              <span class="text-sage tabular-nums">+{{ file.added }}</span>
              <span class="text-rose tabular-nums">−{{ file.removed }}</span>
            </li>
          </ul>
          <button type="button" class="mt-2 rounded-full px-3 py-1.5 text-[13px] text-violet transition-colors hover:bg-mist" @click="showChanges">{{ phrases.ui.seeChanges }}</button>
          <p v-if="clashes.length" class="mt-2 flex gap-2 text-[13.5px] leading-snug text-rose" role="alert"><TriangleAlert :size="16" class="mt-px shrink-0" />{{ phrases.ui.clash(short(clashes)) }}</p>
          <template v-else>
            <p v-for="other in work?.alsoIn" :key="other.who" class="mt-2 flex gap-2 text-[13px] leading-snug text-honey"><TriangleAlert :size="16" class="mt-px shrink-0" />{{ phrases.ui.alsoIn(nameFor(other.who), short(other.files)) }}</p>
          </template>
        </template>
        <p class="mt-2.5 text-[13px] leading-snug" :class="sure ? 'text-rose' : 'text-soft'">{{ sure ? phrases.ui.endSure : files.length ? phrases.ui.takeHint : phrases.ui.endHint }}</p>
        <p v-if="failed" class="mt-2 text-[13px] text-rose" role="alert">{{ phrases.ui.folderProblem.other }}</p>
        <div class="mt-3 flex flex-wrap justify-end gap-1.5">
          <button v-if="files.length" type="button" class="mr-auto rounded-full px-3.5 py-2 text-[13.5px] transition-colors disabled:opacity-40" :class="sure ? 'bg-rose text-white' : 'text-soft hover:bg-ink/5 hover:text-ink'" :disabled="pending" @click="finish">{{ phrases.ui.endAnyway }}</button>
          <button v-else type="button" class="rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e] disabled:opacity-40" :disabled="pending" @click="finish">{{ phrases.ui.endJob }}</button>
          <button v-if="clashes.length" type="button" class="rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e] disabled:opacity-40" :disabled="pending" @click="sortOut">{{ phrases.ui.sortOut(nameOf(workspace.desk)) }}</button>
          <button v-else-if="files.length" type="button" class="rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e] disabled:opacity-40" :disabled="pending" @click="take">{{ phrases.ui.takeInto }}</button>
        </div>
      </section>
    </Transition>
    <button type="button" class="glass flex h-9 items-center gap-2 rounded-full px-4 text-[13.5px] text-violet transition-colors hover:bg-mist" :aria-expanded="workspace.popover === 'take'" @click="workspace.togglePopover('take')">
      <FolderInput :size="16" :stroke-width="1.75" />
      {{ files.length ? `${phrases.ui.takeOver} (${files.length})` : phrases.ui.endJob }}
    </button>
  </div>
</template>
