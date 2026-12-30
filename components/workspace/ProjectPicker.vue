<script setup lang="ts">
import { ArrowLeft, Check, CornerLeftUp, Folder, FolderCode, FolderPlus, X } from '@lucide/vue'
import type { ProjectInfo } from '#shared/companion'

/** Which project Mimo works in: one it knows, or another folder on this machine. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { listing, problem, look, open, forget, switchProject } = useProjects()

const browsing = ref(!workspace.projects.length)
const path = ref('')
const panel = useTemplateRef<HTMLElement>('panel')
const field = useTemplateRef<HTMLInputElement>('field')
const list = useTemplateRef<HTMLElement>('list')

watch(listing, async (found) => {
  path.value = found?.path ?? ''
  if (list.value) list.value.scrollTop = 0
  await nextTick()
  // The end of a long path says where you are.
  if (field.value) field.value.scrollLeft = field.value.scrollWidth
  keepFocus()
})
watch(browsing, () => nextTick(keepFocus))

/** The button that was pressed may be gone, and the keyboard should carry on from here. */
function keepFocus() {
  if (document.activeElement === document.body) panel.value?.focus()
}
onMounted(() => { if (browsing.value) void look() })

function browse() {
  browsing.value = true
  if (!listing.value) void look()
}

function choose(project: ProjectInfo) {
  switchProject(project)
  workspace.popover = null
}

async function workHere() {
  // What was typed counts, also without pressing Enter first.
  if (await open(path.value.trim())) workspace.popover = null
}

/** The folder in the path, as it is being typed. */
const name = computed(() => path.value.trim().split(/[\\/]/).filter(Boolean).at(-1) ?? path.value)
</script>

<template>
  <section ref="panel" tabindex="-1" class="glass w-[min(360px,calc(100vw-32px))] rounded-[22px] p-2 outline-none" :aria-label="phrases.ui.projects">
    <template v-if="!browsing">
      <ul class="scroll-quiet max-h-[min(320px,45vh)] overflow-y-auto">
        <li v-for="project in workspace.projects" :key="project.id" class="flex items-center rounded-2xl transition-colors" :class="!workspace.busy && 'hover:bg-ink/5'">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pr-2 pl-3 text-left disabled:opacity-50"
            :disabled="workspace.busy && project.id !== workspace.project?.id"
            :aria-current="project.id === workspace.project?.id || undefined"
            @click="choose(project)"
          >
            <FolderCode :size="17" :stroke-width="1.75" class="shrink-0 text-violet" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[14px] leading-tight">{{ project.name }}</span>
              <span class="block truncate text-[13px] text-soft" :title="project.folder">{{ project.folder }}</span>
            </span>
            <Check v-if="project.id === workspace.project?.id" :size="17" class="mr-1.5 shrink-0 text-violet" />
          </button>
          <IconButton v-if="!project.fixed && project.id !== workspace.project?.id && !workspace.desks.some(desk => desk.copyOf === project.id)" :icon="X" size="sm" :label="phrases.ui.forget(project.name)" class="mr-1.5" @click="forget(project)" />
        </li>
      </ul>
      <p v-if="workspace.busy" class="px-3 pt-2 pb-2.5 text-[13px] leading-snug text-soft">{{ phrases.ui.stillWorking }}</p>
      <button v-else type="button" class="mt-1 flex w-full items-center gap-3 rounded-2xl bg-ink/[0.045] px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-mist" @click="browse">
        <FolderPlus :size="17" :stroke-width="1.75" class="shrink-0 text-violet" />
        {{ phrases.ui.openFolder }}
      </button>
    </template>

    <form v-else @submit.prevent="look(path.trim())">
      <div class="flex items-center gap-1">
        <IconButton v-if="workspace.projects.length" :icon="ArrowLeft" size="sm" :label="phrases.ui.back" @click="browsing = false" />
        <input
          ref="field"
          v-model="path"
          class="min-w-0 flex-1 rounded-full bg-ink/5 px-3.5 py-2 text-[13.5px]"
          :aria-label="phrases.ui.folderPath"
          spellcheck="false"
          autocapitalize="off"
          autocomplete="off"
        >
      </div>

      <ul ref="list" class="scroll-quiet mt-1.5 h-[min(280px,38vh)] overflow-y-auto">
        <li v-if="listing?.parent">
          <button type="button" class="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[14px] text-soft transition-colors hover:bg-ink/5" @click="look(listing.parent)">
            <CornerLeftUp :size="17" :stroke-width="1.75" class="shrink-0" />
            {{ phrases.ui.folderUp }}
          </button>
        </li>
        <li v-for="folder in listing?.folders" :key="folder.path">
          <button type="button" class="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-ink/5" @click="look(folder.path)">
            <component :is="folder.project ? FolderCode : Folder" :size="17" :stroke-width="1.75" class="shrink-0" :class="folder.project ? 'text-violet' : 'text-faint'" />
            <span class="truncate">{{ folder.name }}</span>
          </button>
        </li>
        <li v-if="listing && !listing.folders.length" class="px-3 py-2 text-[14px] text-soft">{{ phrases.ui.noFolders }}</li>
      </ul>

      <p v-if="problem" class="px-3 pt-2 text-[13px] leading-snug text-rose" role="alert">{{ problem }}</p>
      <p class="px-3 pt-2 pb-2.5 text-[13px] leading-snug text-soft">{{ workspace.busy ? phrases.ui.stillWorking : phrases.ui.trust }}</p>
      <button
        type="button"
        class="w-full truncate rounded-full bg-violet px-4 py-2.5 text-[14px] text-white transition-colors hover:bg-[#604d9e] disabled:bg-ink/6 disabled:text-faint"
        :disabled="!path.trim() || workspace.busy"
        @click="workHere"
      >
        {{ phrases.ui.workIn(name) }}
      </button>
    </form>
  </section>
</template>
