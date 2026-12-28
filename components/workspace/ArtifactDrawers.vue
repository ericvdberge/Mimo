<script setup lang="ts">
import { X } from '@lucide/vue'
import { ARTIFACT_ICONS } from '~/composables/artifacts/icons'

/** Everything Mimo has put away. Appears only once there is something in it. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { stowed, takeOut, forget } = useArtifacts()

function open(id: string) {
  workspace.popover = null
  void takeOut(id)
}
watch(() => stowed.value.length, (count) => {
  if (!count && workspace.popover === 'drawers') workspace.popover = null
})
</script>

<template>
  <div class="relative">
    <Transition name="pop">
      <section v-if="workspace.popover === 'drawers'" class="glass absolute bottom-14 left-0 w-[290px] origin-bottom-left rounded-[22px] p-2" :aria-label="phrases.ui.drawers">
        <ul class="scroll-quiet max-h-[320px] overflow-y-auto">
          <li v-for="item in stowed" :key="item.id" class="group flex items-center rounded-2xl transition-colors hover:bg-ink/5">
            <button type="button" class="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pl-3 text-left" @click="open(item.id)">
              <component :is="ARTIFACT_ICONS[item.type]" :size="17" :stroke-width="1.75" class="shrink-0 text-violet" />
              <span class="max-w-[160px] shrink-0 truncate text-[14px]">{{ item.title }}</span>
              <span class="min-w-0 truncate text-[13px] text-soft">{{ item.detail }}</span>
            </button>
            <IconButton :icon="X" size="sm" :label="phrases.ui.throwAway(item.title)" class="mr-1.5" @click="forget(item.id)" />
          </li>
        </ul>
      </section>
    </Transition>
    <Transition name="pop">
      <button
        v-if="stowed.length"
        type="button"
        class="glass flex h-10 items-center gap-2 rounded-full pr-2 pl-4 text-[13.5px] text-soft transition-colors hover:text-ink"
        :aria-expanded="workspace.popover === 'drawers'"
        @click="workspace.togglePopover('drawers')"
      >
        {{ phrases.ui.drawers }}
        <span class="grid h-6 min-w-6 place-items-center rounded-full bg-mist px-1.5 text-[12.5px] text-violet tabular-nums">{{ stowed.length }}</span>
      </button>
    </Transition>
  </div>
</template>
