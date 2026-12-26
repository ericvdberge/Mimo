<script setup lang="ts">
import { ArrowUp, Mic, Paperclip, Square, X } from '@lucide/vue'

const workspace = useWorkspaceStore()
const { send, stop, toggleListening } = useCompanion()

const field = useTemplateRef<HTMLTextAreaElement>('field')
const picker = useTemplateRef<HTMLInputElement>('picker')

const canSend = computed(() => !workspace.listening && (workspace.draft.trim().length > 0 || workspace.attachments.length > 0))
const canStop = computed(() => workspace.busy && !canSend.value)
const placeholder = computed(() => (workspace.listening ? 'Listening' : 'Tell Mimo what you need'))

/** Grows with the text, up to a few lines. */
function resize() {
  const element = field.value
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${Math.min(element.scrollHeight, 132)}px`
}
watch(() => workspace.draft, () => nextTick(resize))

function submit() {
  if (canSend.value) void send()
}

function onKeydown(event: KeyboardEvent) {
  // Enter also confirms a character in many input methods; leave that alone.
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    submit()
  }
}

function onFiles(event: Event) {
  const input = event.target as HTMLInputElement
  for (const file of input.files ?? []) {
    workspace.attachments.push({ id: crypto.randomUUID(), name: file.name, size: file.size })
  }
  input.value = ''
  field.value?.focus()
}

function removeAttachment(id: string) {
  workspace.attachments = workspace.attachments.filter(a => a.id !== id)
}
</script>

<template>
  <form class="flex w-[min(620px,calc(100vw-32px))] flex-col items-center gap-3" @submit.prevent="submit">
    <Transition name="pop">
      <p v-if="workspace.busy && workspace.lastRequest" class="max-w-full truncate px-4 text-[13px] text-soft">
        You asked: {{ workspace.lastRequest.text }}
      </p>
    </Transition>

    <div class="glass w-full rounded-[28px] p-2 transition-shadow duration-300 focus-within:shadow-[0_0_0_1px_rgb(111_91_176/0.28),0_18px_48px_-14px_rgb(84_66_104/0.26)]">
      <TransitionGroup v-if="workspace.attachments.length" tag="ul" name="pop" class="flex flex-wrap gap-1.5 px-2 pt-1 pb-2" aria-label="Attachments">
        <li v-for="file in workspace.attachments" :key="file.id" class="flex max-w-56 items-center gap-1 rounded-full bg-mist py-1 pr-1 pl-3 text-[13px]">
          <span class="truncate">{{ file.name }}</span>
          <button type="button" class="grid size-6 shrink-0 place-items-center rounded-full text-soft hover:bg-ink/8 hover:text-ink" :aria-label="`Remove ${file.name}`" @click="removeAttachment(file.id)">
            <X :size="13" />
          </button>
        </li>
      </TransitionGroup>

      <div class="flex items-end gap-0.5">
        <IconButton :icon="Paperclip" label="Attach files" @click="picker?.click()" />
        <input ref="picker" type="file" multiple class="hidden" @change="onFiles">

        <textarea
          ref="field"
          v-model="workspace.draft"
          rows="1"
          class="min-w-0 flex-1 resize-none bg-transparent px-2 py-[8.5px] text-[16px] leading-[23px] outline-none placeholder:text-faint"
          :placeholder="placeholder"
          :readonly="workspace.listening"
          aria-label="Message"
          @keydown="onKeydown"
        />

        <button
          type="button"
          class="relative grid h-10 shrink-0 place-items-center rounded-full transition-[width,background-color,color] duration-300 ease-out-soft"
          :class="workspace.listening ? 'w-[76px] bg-mist text-violet' : 'w-10 text-soft hover:bg-ink/6 hover:text-ink'"
          :aria-label="workspace.listening ? 'Stop listening' : 'Talk to Mimo (simulated)'"
          :title="workspace.listening ? 'Stop listening' : 'Talk to Mimo (simulated)'"
          :aria-pressed="workspace.listening"
          @click="toggleListening"
        >
          <span v-if="workspace.listening" class="wave" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ animationDelay: `${n * -0.17}s` }" /></span>
          <Mic v-else :size="19" :stroke-width="1.75" />
        </button>

        <button
          v-if="canStop"
          type="button"
          class="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-mist text-violet transition-colors hover:bg-[#e1d8f4]"
          aria-label="Stop"
          title="Stop"
          @click="stop"
        >
          <Square :size="13" fill="currentColor" />
        </button>
        <button
          v-else
          type="submit"
          class="ml-1 grid size-10 shrink-0 place-items-center rounded-full transition-[background-color,color,scale] duration-300 ease-out-soft active:scale-92"
          :class="canSend ? 'bg-violet text-white hover:bg-[#604d9e]' : 'bg-ink/6 text-faint'"
          :disabled="!canSend"
          aria-label="Send"
          title="Send"
        >
          <ArrowUp :size="19" :stroke-width="2" />
        </button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.wave { display: flex; align-items: center; gap: 3px; height: 20px; }
.wave i {
  width: 3px;
  height: 100%;
  border-radius: 2px;
  background: currentColor;
  transform: scaleY(0.25);
  animation: wave 0.95s ease-in-out infinite alternate;
}
.wave i:nth-child(odd) { animation-duration: 0.7s; }
@keyframes wave { to { transform: scaleY(0.95); } }
@media (prefers-reduced-motion: reduce) {
  .wave i { animation: none; transform: scaleY(0.55); }
}
</style>
