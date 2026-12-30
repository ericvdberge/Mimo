<script setup lang="ts">
import { Check, Globe, Terminal, X } from '@lucide/vue'
import type { Question } from '#shared/companion'

/** Something Mimo wants to do. It waits until you say whether it may. */
defineProps<{ question: Question }>()

const phrases = usePhrases()
const { answer } = useCompanion()
</script>

<template>
  <!-- Less see-through than other glass: this has to be read, and Mimo stands right behind it. -->
  <section class="glass w-full rounded-[22px] bg-paper/92 p-4" :aria-label="phrases.mayI">
    <p class="flex items-start gap-2.5 text-[14.5px] leading-snug">
      <component :is="question.kind === 'site' ? Globe : Terminal" :size="17" :stroke-width="1.75" class="mt-px shrink-0 text-violet" />
      {{ question.why || phrases.mayI }}
    </p>
    <pre class="well scroll-quiet mt-3 max-h-[min(180px,28vh)] overflow-y-auto px-3.5 py-2.5 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap" tabindex="0">{{ question.what }}</pre>
    <div class="mt-3 flex flex-wrap items-center justify-end gap-1.5">
      <button v-if="question.always" type="button" class="mr-auto max-w-full truncate rounded-full px-3 py-2 text-[13px] text-violet transition-colors hover:bg-mist" :title="phrases.ui.dontAskAgain(question.always)" @click="answer(question, 'always')">{{ phrases.ui.dontAskAgain(question.always) }}</button>
      <button type="button" class="flex items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="answer(question, 'no')"><X :size="15" :stroke-width="2" aria-hidden="true" />{{ phrases.ui.ratherNot }}</button>
      <button type="button" class="flex items-center gap-1.5 rounded-full bg-violet px-4 py-2 text-[13.5px] text-white transition-colors hover:bg-[#604d9e]" @click="answer(question, 'yes')"><Check :size="15" :stroke-width="2.25" aria-hidden="true" />{{ phrases.ui.goAhead }}</button>
    </div>
  </section>
</template>
