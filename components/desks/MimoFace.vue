<script setup lang="ts">
import type { Color } from '#shared/desk'
import { COATS } from '~/composables/mascot/look'

/** The head of a Mimo in a round frame. It grows along with whatever size it is given. */
defineProps<{ color: Color }>()
</script>

<template>
  <span class="relative block overflow-hidden rounded-full" :style="{ background: COATS[color].face }" aria-hidden="true">
    <img :src="`/mimo/${color}-rest.webp`" alt="" draggable="false" class="absolute top-[8%] left-[-40.3%] w-[180.6%] max-w-none select-none">
  </span>
</template>
