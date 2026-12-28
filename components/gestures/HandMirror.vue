<script setup lang="ts">
import { Grab, Hand, Pointer, SquareMousePointer, ThumbsUp, ZoomIn } from '@lucide/vue'
import type { Component } from 'vue'
import type { Doing } from '~/composables/gestures/HandControl'

/** A small mirror while the camera is on, and what your hands can do. */
const workspace = useWorkspaceStore()
const stage = useStage()
const phrases = usePhrases()
const { seen } = useGestures()

const GUIDE: { doing: NonNullable<Doing>; icon: Component }[] = [
  { doing: 'point', icon: Pointer },
  { doing: 'pinch', icon: SquareMousePointer },
  { doing: 'move', icon: Grab },
  { doing: 'stretch', icon: ZoomIn },
  { doing: 'thumb', icon: ThumbsUp },
  { doing: 'palm', icon: Hand },
]

const video = useTemplateRef<HTMLVideoElement>('video')
const drawing = useTemplateRef<HTMLCanvasElement>('drawing')
watch(video, (element) => { if (element) element.srcObject = workspace.watching })

/** Every finger, as the joints it goes through. */
const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]]
let drawn: unknown

function draw() {
  const canvas = drawing.value
  const hands = seen()
  if (!canvas || hands === drawn) return
  drawn = hands
  const { width, height } = canvas
  const pen = canvas.getContext('2d')!
  pen.clearRect(0, 0, width, height)
  pen.strokeStyle = '#fffdfa'
  pen.lineWidth = 5
  pen.lineCap = pen.lineJoin = 'round'
  pen.beginPath()
  for (const { spots } of hands) {
    for (const finger of FINGERS) finger.forEach((joint, i) => pen[i ? 'lineTo' : 'moveTo'](spots[joint]!.x * width, spots[joint]!.y * height))
  }
  pen.stroke()
}
onMounted(() => stage.listeners.add(draw))
onBeforeUnmount(() => stage.listeners.delete(draw))
</script>

<template>
  <div class="relative">
    <Transition name="pop">
      <section v-if="workspace.popover === 'gestures'" class="glass absolute bottom-[calc(100%+12px)] left-0 w-[330px] origin-bottom-left rounded-[22px] p-2" :aria-label="phrases.ui.gestures">
        <dl>
          <div v-for="{ doing, icon } in GUIDE" :key="doing" class="flex items-center gap-3 rounded-2xl px-3 py-2 transition-colors duration-200" :class="workspace.doing === doing && 'bg-mist'">
            <component :is="icon" :size="20" :stroke-width="1.75" class="shrink-0 text-violet" />
            <div class="min-w-0 leading-snug">
              <dt class="text-[14px]">{{ phrases.ui.hands[doing][0] }}</dt>
              <dd class="text-[13px] text-soft">{{ phrases.ui.hands[doing][1] }}</dd>
            </div>
          </div>
        </dl>
        <p class="px-3 pt-1.5 pb-2 text-[13px] leading-snug text-soft">{{ phrases.ui.cameraHint }}</p>
      </section>
    </Transition>
    <button
      type="button"
      class="glass relative block h-[88px] w-[118px] overflow-hidden rounded-[20px]"
      :aria-label="phrases.ui.gestures"
      :title="phrases.ui.gestures"
      :aria-expanded="workspace.popover === 'gestures'"
      @click="workspace.togglePopover('gestures')"
    >
      <!-- Mirrored, like the hands on the page. -->
      <video ref="video" class="size-full -scale-x-100 object-cover" autoplay muted playsinline />
      <canvas ref="drawing" width="480" height="360" class="absolute inset-0 size-full -scale-x-100 object-cover opacity-90" />
    </button>
  </div>
</template>
