<script setup lang="ts">
import type { MotionPreference } from '#shared/mascot'
import type { SpeechPreference } from '~/composables/useWorkspaceStore'

const mascot = useMascotStore()
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const ui = computed(() => phrases.value.ui)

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
      <ChoiceRow v-model="mascot.tempo" :label="ui.pace" :options="tempos" />
      <ChoiceRow v-model="mascot.motionPreference" :label="ui.motion" :options="motions" />
    </div>
    <p class="mt-4 text-[13px] leading-snug text-soft">
      {{ ui.reducedHint }}
    </p>
  </section>
</template>
