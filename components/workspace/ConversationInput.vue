<script setup lang="ts">
import { ArrowUp, Hand, Mic, Paperclip, Square, X } from '@lucide/vue'

const workspace = useWorkspaceStore()
const stage = useStage()
const phrases = usePhrases()
const { send, stop, toggleListening, nextColor } = useCompanion()
const { toggle: toggleCamera } = useGestures()

const field = useTemplateRef<HTMLTextAreaElement>('field')
const picker = useTemplateRef<HTMLInputElement>('picker')

const canSend = computed(() => !(workspace.overview && (!nextColor.value || workspace.opening)) && (workspace.draft.trim().length > 0 || workspace.attachments.length > 0))
const canStop = computed(() => !workspace.overview && (workspace.busy || workspace.speaking) && !canSend.value)
const placeholder = computed(() => (workspace.strange ? phrases.value.ui.sayHi : workspace.listening ? phrases.value.listening : workspace.overview ? (nextColor.value ? phrases.value.tellNew(phrases.value.colors[nextColor.value]) : phrases.value.allBusy) : workspace.desks.length > 1 ? phrases.value.tellColor(phrases.value.colors[workspace.desk.color]) : phrases.value.placeholder))
const micLabel = computed(() => (workspace.listening ? phrases.value.ui.stopListening : workspace.voice ? phrases.value.ui.talk : phrases.value.ui.talkSimulated))

/** The bars follow your voice. Written straight to the element, once per frame. */
const wave = useTemplateRef<HTMLElement>('wave')
function showLevel() {
  wave.value?.style.setProperty('--level', stage.heard.toFixed(3))
}
onMounted(() => stage.listeners.add(showLevel))
onBeforeUnmount(() => stage.listeners.delete(showLevel))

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
    workspace.attachments.push({ id: crypto.randomUUID(), name: file.name, size: file.size, file })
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
    <Transition name="pop" mode="out-in">
      <p v-if="workspace.overview" class="text-[13px]" :class="workspace.openingProblem ? 'text-rose' : 'text-soft'" role="status">{{ workspace.opening ? phrases.ui.starting : workspace.openingProblem }}</p>
      <QuestionCard v-else-if="workspace.questions[0]" :key="workspace.questions[0].id" :question="workspace.questions[0]" />
      <p v-else-if="workspace.busy && workspace.lastRequest" class="max-w-full truncate px-4 text-[13px] text-soft">
        {{ phrases.asked }} {{ workspace.lastRequest.text }}
      </p>
      <TakeOver v-else-if="workspace.deskId !== 'mine'" />
    </Transition>

    <div class="glass w-full rounded-[28px] p-2 transition-shadow duration-300 focus-within:shadow-[0_0_0_1px_rgb(111_91_176/0.28),0_18px_48px_-14px_rgb(84_66_104/0.26)]">
      <TransitionGroup v-if="workspace.attachments.length" tag="ul" name="pop" class="flex flex-wrap gap-1.5 px-2 pt-1 pb-2" aria-label="Attachments">
        <li v-for="file in workspace.attachments" :key="file.id" class="flex max-w-56 items-center gap-1 rounded-full bg-mist py-1 pr-1 pl-3 text-[13px]">
          <span class="truncate">{{ file.name }}</span>
          <button type="button" class="grid size-6 shrink-0 place-items-center rounded-full text-soft hover:bg-ink/8 hover:text-ink" :aria-label="phrases.ui.remove(file.name)" @click="removeAttachment(file.id)">
            <X :size="13" />
          </button>
        </li>
      </TransitionGroup>

      <div class="flex items-end gap-0.5">
        <IconButton :icon="Paperclip" :label="phrases.ui.attach" @click="picker?.click()" />
        <input ref="picker" type="file" multiple class="hidden" @change="onFiles">

        <textarea
          ref="field"
          v-model="workspace.draft"
          rows="1"
          class="min-w-0 flex-1 resize-none bg-transparent px-2 py-[8.5px] text-[16px] leading-[23px] outline-none placeholder:truncate placeholder:text-faint"
          :placeholder="placeholder"
          :readonly="workspace.hearing"
          :aria-label="phrases.ui.message"
          @keydown="onKeydown"
        />

        <IconButton
          v-if="workspace.gestures"
          class="max-lg:hidden"
          :icon="Hand"
          :label="workspace.watching ? phrases.ui.stopWatching : phrases.ui.useHands"
          :active="!!workspace.watching"
          :aria-pressed="!!workspace.watching"
          @click="toggleCamera"
        />
        <button
          type="button"
          class="relative grid h-10 shrink-0 place-items-center rounded-full transition-[width,background-color,color] duration-300 ease-out-soft"
          :class="workspace.listening ? 'w-[76px] bg-mist text-violet' : 'w-10 text-soft hover:bg-ink/6 hover:text-ink'"
          :aria-label="micLabel"
          :title="micLabel"
          :aria-pressed="workspace.listening"
          @click="toggleListening"
        >
          <span v-if="workspace.listening" ref="wave" class="wave" :class="{ simulated: !workspace.voice }" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ animationDelay: `${n * -0.17}s`, '--reach': 1 - Math.abs(n - 4) * 0.16 - (n % 2) * 0.18 }" /></span>
          <Mic v-else :size="19" :stroke-width="1.75" />
        </button>

        <button
          v-if="canStop"
          type="button"
          class="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-mist text-violet transition-colors hover:bg-[#e1d8f4]"
          :aria-label="phrases.ui.stop"
          :title="phrases.ui.stop"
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
          :aria-label="phrases.ui.send"
          :title="phrases.ui.send"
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
  transform: scaleY(calc(0.2 + var(--level, 0) * var(--reach) * 0.8));
}
.simulated i { animation: wave 0.95s ease-in-out infinite alternate; }
.simulated i:nth-child(odd) { animation-duration: 0.7s; }
@keyframes wave { from { transform: scaleY(0.25); } to { transform: scaleY(0.95); } }
@media (prefers-reduced-motion: reduce) {
  .simulated i { animation: none; transform: scaleY(0.55); }
}
</style>
