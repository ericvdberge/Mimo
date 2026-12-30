<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { Mood } from '#shared/desk'

/** All of them next to each other. How they stand says how it goes. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { desks, moodOf, nameOf, titleFor, goTo, nextColor, answer } = useDesks()

const POSES: Record<Mood, string> = { asks: 'asks', works: 'works', shows: 'shows', done: 'done', failed: 'rest', rest: 'rest' }

const headline = computed(() => {
  const moods = desks.value.map(moodOf)
  const count = (...which: Mood[]) => moods.filter(mood => which.includes(mood)).length
  return phrases.value.allOfThem(count('asks', 'failed'), count('shows', 'done'), count('works'))
})
</script>

<template>
  <section class="absolute inset-0 z-40 flex flex-col items-center overflow-y-auto bg-ivory px-7 pt-[96px] pb-[150px] max-sm:px-4 max-sm:pt-[136px]" :aria-label="phrases.ui.allJobs">
    <h2 class="mt-auto text-center text-[clamp(24px,2.6vw,36px)] leading-[1.15] tracking-[-0.03em] text-balance">{{ headline }}</h2>
    <ul class="mt-6 mb-auto flex w-full max-w-[1280px] flex-wrap justify-center gap-x-3 gap-y-8">
      <li v-for="desk in desks" :key="desk.id" class="flex w-[228px] flex-col items-center text-center">
        <button type="button" class="group flex w-full flex-col items-center rounded-[26px] px-2 pt-2 pb-3 transition-colors hover:bg-paper/70" @click="goTo(desk.id)">
          <img :src="`/mimo/${desk.color}-${POSES[moodOf(desk)]}.webp`" alt="" class="h-[clamp(170px,32vh,290px)] w-auto transition-transform duration-500 ease-out-soft group-hover:-translate-y-1 motion-reduce:transition-none">
          <span class="mt-2 line-clamp-2 text-[16px] leading-snug tracking-[-0.01em]">{{ titleFor(desk) }}</span>
          <span class="mt-0.5 max-w-full truncate text-[13px] text-soft">{{ [nameOf(desk), desk.project?.name].filter(Boolean).join(' · ') }}</span>
          <MoodChip :mood="moodOf(desk)" class="mt-2" />
          <span v-if="moodOf(desk) !== 'rest' && !desk.questions.length" class="mt-2 line-clamp-2 text-[13.5px] leading-snug text-soft">{{ desk.caption.text }}</span>
        </button>
        <div v-if="desk.questions[0]" class="w-full px-1">
          <p class="text-[13.5px] leading-snug">{{ desk.questions[0].why || phrases.mayI }}</p>
          <pre class="well scroll-quiet mt-2 max-h-[84px] overflow-y-auto px-3 py-2 text-left font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap" tabindex="0">{{ desk.questions[0].what }}</pre>
          <div class="mt-2 flex justify-center gap-1.5">
            <button type="button" class="rounded-full px-3.5 py-1.5 text-[13.5px] text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="answer(desk.questions[0], 'no', desk)">{{ phrases.ui.ratherNot }}</button>
            <button type="button" class="rounded-full bg-violet px-3.5 py-1.5 text-[13.5px] text-white transition-colors hover:bg-[#604d9e]" @click="answer(desk.questions[0], 'yes', desk)">{{ phrases.ui.goAhead }}</button>
          </div>
        </div>
      </li>
      <li v-if="nextColor" class="flex w-[228px] flex-col items-center px-2 pt-2">
        <button type="button" class="grid h-[clamp(170px,32vh,290px)] w-[168px] place-content-center justify-items-center gap-2 rounded-[26px] border-2 border-dashed border-line text-[14px] text-soft transition-colors hover:border-lavender hover:text-violet" @click="workspace.togglePopover('desk')">
          <Plus :size="24" :stroke-width="1.75" />
          {{ phrases.ui.newJob }}
        </button>
      </li>
    </ul>
  </section>
</template>
