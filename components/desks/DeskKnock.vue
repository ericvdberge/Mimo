<script setup lang="ts">
/** Another Mimo wants to know something. You can answer without going there. */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { desks, nameOf, titleFor, goTo, answer } = useDesks()

/** What you put off. The mark on its face stays. */
const later = ref<string[]>([])
const asking = computed(() => (workspace.overview ? undefined : desks.value.find(desk => !workspace.isHere(desk) && desk.questions[0] && !later.value.includes(desk.questions[0].id))))
const question = computed(() => asking.value?.questions[0])
</script>

<template>
  <Transition name="pop" mode="out-in">
    <section v-if="asking && question" :key="question.id" class="glass w-[min(340px,calc(100vw-32px))] rounded-[22px] bg-paper/92 p-4" :aria-label="phrases.ui.asksYou(nameOf(asking))" role="status">
      <div class="flex items-center gap-3">
        <MimoFace :color="asking.color" class="size-10 shrink-0" />
        <p class="min-w-0 leading-tight">
          <span class="block text-[14.5px]">{{ phrases.ui.asksYou(nameOf(asking)) }}</span>
          <span class="block truncate text-[13px] text-soft">{{ titleFor(asking) }}</span>
        </p>
      </div>
      <p v-if="question.why" class="mt-3 text-[14px] leading-snug">{{ question.why }}</p>
      <pre class="well scroll-quiet mt-2.5 max-h-[120px] overflow-y-auto px-3 py-2 font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap" tabindex="0">{{ question.what }}</pre>
      <div class="mt-3 flex items-center justify-end gap-1">
        <button type="button" class="mr-auto rounded-full px-3 py-2 text-[13.5px] text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="later.push(question.id)">{{ phrases.ui.later }}</button>
        <button type="button" class="rounded-full px-3 py-2 text-[13.5px] text-violet transition-colors hover:bg-mist" @click="goTo(asking.id)">{{ phrases.ui.goThere }}</button>
        <button type="button" class="rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e]" @click="answer(question, 'yes', asking)">{{ phrases.ui.goAhead }}</button>
      </div>
    </section>
  </Transition>
</template>
