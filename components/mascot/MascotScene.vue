<script setup lang="ts">
import { TresCanvas, type TresContext } from '@tresjs/core'
import { NeutralToneMapping, PCFShadowMap, PMREMGenerator, SRGBColorSpace, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { MascotRig } from '~/composables/mascot/rig'

/** Camera, light and air around the mascot. The canvas is transparent and never takes pointer events. */
const emit = defineEmits<{ view: []; failed: [] }>()

const rig = shallowRef<MascotRig | null>(null)
let environment: WebGLRenderTarget | null = null

function onReady({ renderer, scene }: TresContext) {
  // Image-based light gives the matte surfaces their soft, room-lit falloff.
  const generator = new PMREMGenerator(renderer.instance as WebGLRenderer)
  const room = new RoomEnvironment()
  environment = generator.fromScene(room, 0.06)
  scene.value.environment = environment.texture
  scene.value.environmentIntensity = 0.34
  room.dispose()
  generator.dispose()
}

onBeforeUnmount(() => environment?.dispose())
</script>

<template>
  <TresCanvas
    alpha
    premultiplied-alpha
    :clear-alpha="0"
    antialias
    shadows
    :shadow-map-type="PCFShadowMap"
    :tone-mapping="NeutralToneMapping"
    :tone-mapping-exposure="1"
    :output-color-space="SRGBColorSpace"
    :dpr="[1, 2]"
    power-preference="high-performance"
    @ready="onReady"
    @error="emit('failed')"
  >
    <TresPerspectiveCamera :position="[0, 1.55, 7.7]" :fov="26" :near="1" :far="30" :look-at="[0, 1.14, 0]" />

    <TresHemisphereLight :args="['#fff8f0', '#dccbe2', 1.2]" />
    <TresDirectionalLight
      :position="[-3.6, 5, 3.9]"
      :intensity="2.35"
      color="#fff3e4"
      cast-shadow
      :shadow-mapSize-width="2048"
      :shadow-mapSize-height="2048"
      :shadow-camera-left="-3.4"
      :shadow-camera-right="3.4"
      :shadow-camera-top="2.8"
      :shadow-camera-bottom="-2"
      :shadow-camera-near="1"
      :shadow-camera-far="14"
      :shadow-radius="7"
      :shadow-bias="-0.0004"
      :shadow-normalBias="0.025"
    />
    <!-- A cool lavender edge that separates white from ivory. -->
    <TresDirectionalLight :position="[3.4, 2.6, -3]" :intensity="1.5" color="#cbbdf2" />

    <MascotModel @ready="rig = $event" />
    <MascotAnimator v-if="rig" :rig="rig" @view="emit('view')" />
  </TresCanvas>
</template>
