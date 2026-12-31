<script setup lang="ts">
import type { Mood } from '#shared/desk'

defineProps<{ mood: Mood }>()
const phrases = usePhrases()

const LOOKS: Record<Mood, string> = {
  asks: 'bg-[#f8e2dd] text-[#91382f]',
  failed: 'bg-[#f8e2dd] text-[#91382f]',
  works: 'bg-[#ebe6ea] text-[#5f5768]',
  rest: 'bg-[#ebe6ea] text-[#5f5768]',
  shows: 'bg-mist text-[#5f4c9e]',
  done: 'bg-[#dcedde] text-[#336143]',
}
</script>

<template>
  <span class="inline-block rounded-full px-2.5 py-0.5 text-[12.5px]" :class="LOOKS[mood]">{{ phrases.moods[mood] }}</span>
</template>
