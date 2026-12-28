<script setup lang="ts">
import { createMascotRig, type MascotRig } from '~/composables/mascot/rig'

/** Builds the character and puts it in the scene. The animator owns it from there. */
const emit = defineEmits<{ ready: [rig: MascotRig] }>()

const rig = createMascotRig()
onMounted(() => emit('ready', rig))
</script>

<template>
  <!-- Disposal is handled by the engine, which also adds meshes of its own to the rig. -->
  <primitive :object="rig.root" :dispose="null" />
</template>
