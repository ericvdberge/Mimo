<script setup lang="ts">
import { SlidersHorizontal } from '@lucide/vue'
import { MASCOT_STATES, type MascotState } from '#shared/mascot'
import { createDemoArtifact, type SampleType } from '~/composables/artifacts/demo'
import { createDemoWalk } from '~/composables/artifacts/demo-walk'
import { ARTIFACT_ICONS } from '~/composables/artifacts/icons'
import { demoLine } from '~/composables/companion/mock'

/** Stage directions for trying things out. Every button dispatches the same events a backend would. */
const workspace = useWorkspaceStore()
const mascot = useMascotStore()
const { dispatch } = useCompanion()

const STATE_NAMES: Record<MascotState, string> = {
  IDLE: 'Idle',
  LISTENING: 'Listening',
  THINKING: 'Thinking',
  WORKING: 'Working',
  PRESENTING: 'Presenting',
  SUCCESS: 'Success',
  ERROR: 'Error',
}
const SAMPLES: Record<SampleType, string> = {
  'video': 'Video',
  'git-diff': 'Git diff',
  'screenshot': 'Screenshot',
  'test-results': 'Test results',
  'review': 'Review',
  'live-preview': 'Live preview',
  'activity': 'Activity',
}

function review() {
  void dispatch({ type: 'say', text: demoLine('walk') })
  void dispatch({ type: 'walk', walk: createDemoWalk() })
}

function present(type: SampleType) {
  void dispatch({ type: 'say', text: demoLine(type) })
  void dispatch({ type: 'present', artifact: createDemoArtifact(type) })
}

/** 1 to 7 switch states while nobody is typing. */
function onKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if ((event.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
  const state = MASCOT_STATES[Number(event.key) - 1]
  if (state) void dispatch({ type: 'state', state })
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="relative">
    <Transition name="pop">
      <section v-if="workspace.popover === 'demo'" class="glass absolute right-0 bottom-14 w-[316px] origin-bottom-right rounded-[22px] p-5" aria-label="Demo controls">
        <h2 class="mb-2.5 text-[13px] text-soft">Present a sample</h2>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            v-for="(name, type) in SAMPLES"
            :key="type"
            type="button"
            class="flex items-center gap-2.5 rounded-[14px] bg-ink/[0.045] px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-mist"
            @click="present(type)"
          >
            <component :is="ARTIFACT_ICONS[type]" :size="16" :stroke-width="1.75" class="shrink-0 text-violet" />
            {{ name }}
          </button>
          <button type="button" class="flex items-center gap-2.5 rounded-[14px] bg-ink/[0.045] px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-mist" @click="review">
            <component :is="ARTIFACT_ICONS.parts" :size="16" :stroke-width="1.75" class="shrink-0 text-violet" />
            Pull request
          </button>
        </div>
        <h2 class="mt-5 mb-2.5 text-[13px] text-soft">Mimo’s state</h2>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="state in MASCOT_STATES"
            :key="state"
            type="button"
            class="rounded-full px-3 py-1.5 text-[13.5px] transition-colors"
            :class="mascot.state === state ? 'bg-violet text-white' : 'bg-ink/[0.045] hover:bg-mist'"
            :aria-pressed="mascot.state === state"
            @click="dispatch({ type: 'state', state })"
          >
            {{ STATE_NAMES[state] }}
          </button>
        </div>
        <p class="mt-4 text-[13px] leading-snug text-soft">Keys 1 to 7 switch states too. Everything here is sample content.</p>
      </section>
    </Transition>
    <button
      type="button"
      class="glass flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] text-soft transition-colors hover:text-ink"
      :aria-expanded="workspace.popover === 'demo'"
      @click="workspace.togglePopover('demo')"
    >
      <SlidersHorizontal :size="15" :stroke-width="1.75" />
      Demo
    </button>
  </div>
</template>
