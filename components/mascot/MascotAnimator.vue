<script setup lang="ts">
import { useLoop, useTres } from '@tresjs/core'
import type { PerspectiveCamera } from 'three'
import { createLens } from '~/composables/artifacts/lens'
import type { MascotRig } from '~/composables/mascot/rig'

/** Renders nothing. Runs the animation engine from the scene's own render loop. */
const props = defineProps<{ rig: MascotRig }>()
/** `view` fires once the scene can be measured, and again whenever its size changes. */
const emit = defineEmits<{ view: [] }>()

const stage = useStage()
const { camera, sizes } = useTres()
const { tick } = useMascotAnimation(props.rig)
const { onBeforeRender } = useLoop()

watch(
  [camera, sizes.width, sizes.height],
  ([current, width, height]) => {
    if (!current || !width || !height) return
    const view = current as PerspectiveCamera
    stage.width = width
    stage.height = height
    view.aspect = width / height
    view.updateProjectionMatrix()
    view.updateMatrixWorld()
    stage.lens = createLens(view, stage)
    emit('view')
  },
  { immediate: true },
)

const { off } = onBeforeRender(({ delta }) => tick(delta))
onBeforeUnmount(() => {
  off()
  stage.lens = null
})
</script>

<template>
  <slot />
</template>
