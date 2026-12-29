<script setup lang="ts">
import type { MotionPreference } from '#shared/mascot'
import type { SpeechPreference } from '~/composables/useWorkspaceStore'

const mascot = useMascotStore()
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const ui = computed(() => phrases.value.ui)
const { learnVoice } = useCompanion()

function learn() {
  workspace.popover = null
  learnVoice()
}

const tempos = computed(() => [
  { value: 0.75, label: ui.value.unhurried },
  { value: 1, label: ui.value.natural },
  { value: 1.35, label: ui.value.brisk },
])
const motions = computed((): { value: MotionPreference; label: string }[] => [
  { value: 'system', label: ui.value.system },
  { value: 'full', label: ui.value.full },
  { value: 'reduced', label: ui.value.reduced },
])
const speeches = computed((): { value: SpeechPreference; label: string }[] => [
  { value: 'reply', label: ui.value.whenSpoken },
  { value: 'always', label: ui.value.always },
  { value: 'never', label: ui.value.never },
])
</script>

<template>
  <section class="glass w-[300px] rounded-[22px] p-5" :aria-label="ui.settings">
    <div class="space-y-5">
      <ChoiceRow v-if="workspace.voice" v-model="workspace.speech" :label="ui.aloud" :options="speeches" />
      <div v-if="workspace.voice">
        <h3 class="mb-1.5 text-[13px] text-soft">{{ ui.yourVoice }}</h3>
        <p class="text-[13px] leading-snug text-soft">{{ ui.yourVoiceHint }}</p>
        <button type="button" class="mt-2 rounded-full bg-mist px-3 py-1.5 text-[13px] text-violet transition-colors hover:bg-[#e1d8f4]" @click="learn">{{ ui.learnVoice }}</button>
      </div>
      <ChoiceRow v-model="mascot.tempo" :label="ui.pace" :options="tempos" />
      <ChoiceRow v-model="mascot.motionPreference" :label="ui.motion" :options="motions" />
    </div>
    <p class="mt-4 text-[13px] leading-snug text-soft">
      {{ ui.reducedHint }}
    </p>
  </section>
</template>
