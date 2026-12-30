<script setup lang="ts">
import { Settings2 } from '@lucide/vue'

const workspace = useWorkspaceStore()
const phrases = usePhrases()
</script>

<template>
  <header class="pointer-events-none absolute inset-x-0 top-0 z-50 flex h-[72px] items-center justify-between px-7 max-sm:px-4">
    <h1 class="text-[21px] font-medium tracking-[-0.035em]">atelier<span class="text-lavender">.</span></h1>
    <div class="pointer-events-none absolute top-[6px] left-1/2 flex -translate-x-1/2 flex-col items-center max-sm:top-[58px]">
      <DeskBar v-if="workspace.connection === 'connected' || workspace.connection === 'demo'" class="pointer-events-auto" />
      <Transition name="pop"><NewDesk v-if="workspace.popover === 'desk'" class="pointer-events-auto absolute top-[68px]" /></Transition>
    </div>
    <div class="pointer-events-auto relative flex items-center gap-1.5">
      <ConnectionStatus />
      <IconButton
        :icon="Settings2"
        :label="phrases.ui.settings"
        :active="workspace.popover === 'settings'"
        :aria-expanded="workspace.popover === 'settings'"
        @click="workspace.togglePopover('settings')"
      />
      <Transition name="pop">
        <ProjectPicker v-if="workspace.popover === 'projects'" class="absolute top-12 right-0 origin-top-right" />
      </Transition>
      <Transition name="pop">
        <SettingsPanel v-if="workspace.popover === 'settings'" class="absolute top-12 right-0 origin-top-right" />
      </Transition>
    </div>
  </header>
</template>
