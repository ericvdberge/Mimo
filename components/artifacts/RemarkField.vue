<script setup lang="ts">
import { Bookmark, SendHorizontal } from '@lucide/vue'
import type { OpenNote } from '~/composables/artifacts/useNote'

/** Where you write a comment or a reply. Enter puts it in the queue, Escape puts it away. */
defineProps<{
  label: string
  placeholder: string
  /** Also offers to write it down without asking Mimo to do anything. */
  keepable?: boolean
}>()
const text = defineModel<string>({ default: '' })
const emit = defineEmits<{ submit: [text: string]; keep: [text: string]; cancel: [] }>()

const phrases = usePhrases()
const workspace = useWorkspaceStore()
const field = useTemplateRef<HTMLTextAreaElement>('field')

function submit() {
  if (text.value.trim()) emit('submit', text.value.trim())
}

function onKeydown(event: KeyboardEvent) {
  // Enter also confirms a character in many input methods; leave that alone.
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    submit()
  }
  else if (event.key === 'Escape') {
    event.stopPropagation()
    emit('cancel')
  }
}

// With the microphone on you can say it, and a thumbs up places it.
const note = useNote()
/** What was there before the sentence you are saying now. */
let before: string | null = null
const mine: OpenNote = {
  hear(words, final) {
    before ??= text.value.trimEnd()
    text.value = [before, words].filter(Boolean).join(' ')
    if (final) before = null
  },
  ready: () => !!text.value.trim(),
  place: submit,
}
const takeOver = () => { note.value = mine }
onMounted(takeOver)
onBeforeUnmount(() => { if (note.value === mine) note.value = null })

// Focusing would otherwise scroll the code away from under the field.
onMounted(() => {
  field.value?.focus({ preventScroll: true })
  field.value?.form?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <form class="font-sans" @submit.prevent="submit">
    <textarea
      ref="field"
      v-model="text"
      rows="2"
      maxlength="4000"
      class="scroll-quiet field-sizing-content block max-h-[132px] min-h-[62px] w-full resize-none rounded-xl border border-line bg-paper px-3 py-2 text-[14.5px] leading-snug placeholder:text-faint"
      :aria-label="label"
      :placeholder="workspace.listening && workspace.voice ? phrases.ui.sayIt : placeholder"
      @keydown="onKeydown"
      @focus="takeOver"
    />
    <div class="mt-2 flex justify-end gap-1.5">
      <button type="button" class="rounded-full px-3 py-1.5 text-[13px] text-soft transition-colors hover:bg-ink/5 hover:text-ink" @click="emit('cancel')">{{ phrases.ui.cancel }}</button>
      <button v-if="keepable" type="button" class="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] text-violet transition-colors hover:bg-mist disabled:opacity-40" :disabled="!text.trim()" @click="emit('keep', text.trim())"><Bookmark :size="14" :stroke-width="2" aria-hidden="true" />{{ phrases.ui.keep }}</button>
      <button type="submit" class="flex items-center gap-1.5 rounded-full bg-violet px-3.5 py-1.5 text-[13px] text-white transition-opacity disabled:opacity-40" :disabled="!text.trim()"><SendHorizontal :size="14" :stroke-width="2" aria-hidden="true" />{{ phrases.ui.enqueue }}</button>
    </div>
  </form>
</template>
