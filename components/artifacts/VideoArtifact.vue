<script setup lang="ts">
import { Maximize, Pause, Play } from '@lucide/vue'
import type { VideoArtifact } from '~/types/artifact'

const props = defineProps<{ artifact: VideoArtifact; expanded: boolean; settled: boolean }>()

const mascot = useMascotStore()
const phrases = usePhrases()
const video = useTemplateRef<HTMLVideoElement>('video')
const playing = ref(false)
const time = ref(0)
const duration = ref(0)
const failed = ref(false)

const progress = computed(() => (duration.value ? time.value / duration.value : 0))
const chapter = computed(() => props.artifact.data.chapters.findLast(c => c.at <= time.value + 0.05)?.label)

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function toggle() {
  const element = video.value
  if (!element) return
  const start = props.artifact.data.start ?? 0
  if (element.paused && element.currentTime < start) element.currentTime = start
  if (element.paused) void element.play().catch(() => { playing.value = false })
  else element.pause()
}

function seek(event: Event) {
  if (video.value) video.value.currentTime = Number((event.target as HTMLInputElement).value)
}

function syncMetadata() {
  if (video.value && Number.isFinite(video.value.duration)) duration.value = video.value.duration
}
onMounted(syncMetadata)

// Starts once Mimo has finished handing it over, unless less motion was asked for.
watch(() => props.settled, (settled) => {
  if (settled && !mascot.reducedMotion) nextTick(toggle)
}, { immediate: true })
</script>

<template>
  <div class="group relative h-full overflow-hidden rounded-[16px] bg-mist">
    <video
      ref="video"
      class="size-full cursor-pointer object-cover"
      :poster="artifact.data.poster"
      muted
      playsinline
      preload="auto"
      @click="toggle"
      @play="playing = true"
      @pause="playing = false"
      @timeupdate="time = ($event.target as HTMLVideoElement).currentTime"
      @loadedmetadata="syncMetadata"
      @durationchange="syncMetadata"
    >
      <!-- Errors land on the last source once every format has been refused. -->
      <source v-for="(source, i) in artifact.data.sources" :key="source.src" :src="source.src" :type="source.type" @error="failed = i === artifact.data.sources.length - 1">
    </video>
    <p v-if="failed" class="absolute inset-0 grid place-items-center bg-paper/80 text-soft">{{ phrases.ui.noVideo }}</p>

    <button
      v-if="!playing && !failed"
      type="button"
      class="glass absolute top-1/2 left-1/2 grid size-16 -translate-1/2 place-items-center rounded-full text-violet transition-transform duration-300 hover:scale-105"
      aria-label="Play"
      @click="toggle"
    >
      <Play :size="24" fill="currentColor" class="translate-x-0.5" />
    </button>

    <div
      class="glass absolute inset-x-2.5 bottom-2.5 flex h-11 items-center gap-2 rounded-full pr-1.5 pl-1.5 transition-opacity duration-300"
      :class="playing ? 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100' : 'opacity-100'"
    >
      <IconButton size="sm" :icon="playing ? Pause : Play" :label="playing ? 'Pause' : 'Play'" @click="toggle" />
      <span class="font-mono text-[12px] tabular-nums">{{ clock(time) }}</span>
      <div class="relative flex h-8 flex-1 items-center">
        <div class="absolute inset-x-0 h-1 rounded-full bg-ink/12" />
        <div class="absolute left-0 h-1 rounded-full bg-violet" :style="{ width: `${progress * 100}%` }" />
        <span
          v-for="mark in artifact.data.chapters.slice(1)"
          :key="mark.at"
          class="absolute h-1 w-[3px] -translate-x-1/2 bg-paper"
          :style="{ left: `${(mark.at / (duration || 1)) * 100}%` }"
          aria-hidden="true"
        />
        <input
          type="range"
          class="scrub absolute inset-x-0"
          min="0"
          :max="duration || 1"
          step="0.01"
          :value="time"
          aria-label="Seek"
          :aria-valuetext="`${clock(time)}${chapter ? `, ${chapter}` : ''}`"
          @input="seek"
        >
      </div>
      <span v-if="chapter" class="max-w-36 truncate text-[13px] text-soft">{{ chapter }}</span>
      <IconButton size="sm" :icon="Maximize" label="Full screen" @click="video?.requestFullscreen()" />
    </div>
  </div>
</template>

<style scoped>
.scrub { height: 32px; margin: 0; appearance: none; background: transparent; cursor: pointer; }
.scrub::-webkit-slider-thumb {
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-paper);
  box-shadow: 0 0 0 1px rgb(111 91 176 / 0.4), 0 2px 5px rgb(84 66 104 / 0.3);
}
.scrub::-moz-range-thumb {
  width: 13px;
  height: 13px;
  border: 1px solid rgb(111 91 176 / 0.4);
  border-radius: 50%;
  background: var(--color-paper);
}
</style>
