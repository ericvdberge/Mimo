<script setup lang="ts">
import { Copy } from '@lucide/vue'

/** Gives a job to a Mimo that has none yet. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { nextColor, begin } = useDesks()

const text = ref('')
const project = ref(workspace.desk.copyOf ?? workspace.desks[0]!.project?.id)
const field = useTemplateRef<HTMLTextAreaElement>('field')
onMounted(() => {
  workspace.openingProblem = ''
  field.value?.focus()
})

async function start() {
  if (!text.value.trim()) return
  if (await begin({ text: text.value.trim(), attachments: [] }, project.value)) workspace.popover = null
}
function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing) return
  event.preventDefault()
  void start()
}
</script>

<template>
  <form class="glass w-[min(420px,calc(100vw-32px))] rounded-[24px] bg-paper/92 p-4" :aria-label="phrases.ui.newJob" @submit.prevent="start">
    <div class="flex items-center gap-3">
      <MimoFace v-if="nextColor" :color="nextColor" class="size-10 shrink-0" />
      <label for="new-job" class="text-[15.5px]">{{ phrases.ui.whatHasToHappen }}</label>
    </div>
    <textarea id="new-job" ref="field" v-model="text" rows="3" class="well mt-3 block w-full resize-none px-3.5 py-2.5 text-[15px] leading-snug" @keydown.enter="onEnter" />
    <label v-if="workspace.projects.length > 1" class="mt-3 flex items-center gap-3 text-[13.5px] text-soft">
      {{ phrases.ui.inProject }}
      <select v-model="project" class="min-w-0 flex-1 rounded-full bg-ink/5 px-3 py-2 text-ink">
        <option v-for="it in workspace.projects" :key="it.id" :value="it.id">{{ it.name }}</option>
      </select>
    </label>
    <p v-if="workspace.connection === 'connected'" class="mt-3 flex gap-2.5 text-[13px] leading-snug text-soft">
      <Copy :size="16" :stroke-width="1.75" class="mt-px shrink-0 text-violet" />
      <span><span class="text-ink">{{ phrases.ui.ownCopy }}.</span> {{ phrases.ui.ownCopyHint }}</span>
    </p>
    <p v-if="workspace.openingProblem" class="mt-3 text-[13px] leading-snug text-rose" role="alert">{{ workspace.openingProblem }}</p>
    <div class="mt-3 flex justify-end gap-1.5">
      <button type="button" class="rounded-full px-4 py-2 text-[13.5px] text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="workspace.popover = null">{{ phrases.ui.cancel }}</button>
      <button type="submit" class="rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e] disabled:bg-ink/6 disabled:text-faint" :disabled="!text.trim() || workspace.opening || !nextColor">{{ workspace.opening ? phrases.ui.starting : phrases.ui.start }}</button>
    </div>
  </form>
</template>
