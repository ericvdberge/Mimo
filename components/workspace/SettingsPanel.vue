<script setup lang="ts">
import type { MotionPreference } from '~/types/mascot'

const mascot = useMascotStore()

const TEMPO = [
  { value: 0.75, label: 'Unhurried' },
  { value: 1, label: 'Natural' },
  { value: 1.35, label: 'Brisk' },
]
const MOTION: { value: MotionPreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'full', label: 'Full' },
  { value: 'reduced', label: 'Reduced' },
]
</script>

<template>
  <section class="glass w-[300px] rounded-[22px] p-5" aria-label="Settings">
    <div class="space-y-5">
      <ChoiceRow v-model="mascot.tempo" label="Mimo’s pace" :options="TEMPO" />
      <ChoiceRow v-model="mascot.motionPreference" label="Motion" :options="MOTION" />
    </div>
    <p class="mt-4 text-[13px] leading-snug text-soft">
      Reduced keeps Mimo mostly still and opens artifacts without the performance.
    </p>
  </section>
</template>
