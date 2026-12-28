<script setup lang="ts">
import { Hand, ThumbsUp } from '@lucide/vue'

/** Where your hands are on the page. Written straight to the elements, once per frame. */
const stage = useStage()
const { hands } = useGestures()

const cursors = useTemplateRef<HTMLElement[]>('cursors')

function show() {
  const tracks = hands()
  cursors.value?.forEach((element, i) => {
    const hand = tracks[i]
    const signing = !!hand?.held
    const visible = !!hand && (signing || (hand.live && hand.pose !== 'thumb'))
    element.style.opacity = visible ? '1' : '0'
    if (!hand || !visible) return
    element.style.transform = `translate3d(${hand.x.toFixed(1)}px,${hand.y.toFixed(1)}px,0)`
    element.style.setProperty('--grip', hand.pinched ? '1' : (hand.grip * 0.85).toFixed(2))
    element.style.setProperty('--held', hand.held.toFixed(3))
    element.dataset.sign = signing ? hand.pose : ''
    element.toggleAttribute('data-pinched', hand.pinched)
  })
}
onMounted(() => stage.listeners.add(show))
onBeforeUnmount(() => stage.listeners.delete(show))
</script>

<template>
  <div class="pointer-events-none absolute inset-0 z-[70]" aria-hidden="true">
    <div v-for="n in 2" :key="n" ref="cursors" class="cursor absolute top-0 left-0">
      <i class="ring" />
      <i class="dot" />
      <span class="sign">
        <ThumbsUp class="thumb" :size="22" :stroke-width="1.75" />
        <Hand class="palm" :size="22" :stroke-width="1.75" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.cursor { opacity: 0; transition: opacity 0.18s; will-change: transform; }
.cursor > * { position: absolute; translate: -50% -50%; border-radius: 50%; }
.dot { width: 9px; height: 9px; background: var(--color-violet); box-shadow: 0 0 0 2px var(--color-paper); }
/* It closes together with your fingers, so you can see how close they are to a click. */
.ring {
  width: 46px;
  height: 46px;
  border: 2px solid var(--color-violet);
  background: rgb(185 168 230 / 0.2);
  scale: calc(1 - var(--grip, 0) * 0.58);
  opacity: calc(0.45 + var(--grip, 0) * 0.55);
}
[data-pinched] .ring { background: var(--color-violet); }
[data-pinched] .dot { background: var(--color-paper); box-shadow: none; }

/* A sign fills up while you hold it. */
.sign {
  display: none;
  width: 60px;
  height: 60px;
  place-items: center;
  color: var(--color-violet);
  background:
    radial-gradient(circle, var(--color-paper) 0 25px, transparent 25.5px),
    conic-gradient(var(--color-violet) calc(var(--held, 0) * 360deg), var(--color-mist) 0);
  box-shadow: 0 8px 24px -8px rgb(84 66 104 / 0.35);
}
[data-sign='thumb'] .sign, [data-sign='palm'] .sign { display: grid; }
[data-sign='thumb'] .palm, [data-sign='palm'] .thumb { display: none; }
[data-sign='thumb'] :is(.ring, .dot), [data-sign='palm'] :is(.ring, .dot) { display: none; }
</style>
