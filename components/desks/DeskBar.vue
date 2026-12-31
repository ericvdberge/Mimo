<script setup lang="ts">
import { Check, LayoutGrid, Plus } from '@lucide/vue'
import type { Mood } from '#shared/desk'
import type { Desk } from '~/composables/useWorkspaceStore'

/**
 * Every Mimo at the top of the page. At rest that is a row of small faces and
 * nothing else. Point at them and they grow, with the bar around them.
 */
const workspace = useWorkspaceStore()
const phrases = usePhrases()
const { desks, moodOf, nameOf, titleFor, goTo, showAll, nextColor } = useDesks()

const bar = useTemplateRef<HTMLElement>('bar')
const open = ref(false)
const pointed = ref<string | null>(null)
let closing: ReturnType<typeof setTimeout> | undefined

/** What the line below the bar is about: the one you point at, or else the one you are with. */
const about = computed(() => desks.value.find(({ id }) => id === pointed.value))

const MARKS: Partial<Record<Mood, string>> = { asks: 'bg-[#a8443b]', failed: 'bg-[#a8443b]', shows: 'bg-violet', done: 'bg-[#3f7a52]' }

function unfold() {
  clearTimeout(closing)
  open.value = true
}
/** A moment later, so a hand that slips does not shut it. */
function fold() {
  clearTimeout(closing)
  closing = setTimeout(() => { open.value = false; pointed.value = null }, 280)
}

/** A mouse opens it by being there. A finger cannot, so its first tap only opens. */
function onEnter(event: PointerEvent) { if (event.pointerType !== 'touch') unfold() }
function onLeave(event: PointerEvent) { if (event.pointerType !== 'touch') fold() }
function onFocus(event: FocusEvent) { if ((event.target as HTMLElement).matches(':focus-visible')) unfold() }
function onBlur(event: FocusEvent) { if (!bar.value?.contains(event.relatedTarget as Node | null)) fold() }
function onPress(event: MouseEvent) {
  if (open.value || (event as PointerEvent).pointerType !== 'touch') return
  event.stopPropagation()
  event.preventDefault()
  unfold()
}
function onOutside(event: PointerEvent) { if (open.value && !bar.value?.contains(event.target as Node)) fold() }

function choose(desk: Desk, event: MouseEvent) {
  // A mouse is still there, and may be on its way to the next one.
  if ((event as PointerEvent).pointerType !== 'mouse') fold()
  void goTo(desk.id)
}

onMounted(() => window.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => {
  clearTimeout(closing)
  window.removeEventListener('pointerdown', onOutside)
})
</script>

<template>
  <nav
    ref="bar"
    class="bar relative flex items-center rounded-full"
    :class="open ? 'is-open glass' : 'gap-[9px]'"
    :aria-label="phrases.ui.jobs"
    @pointerenter="onEnter"
    @pointerleave="onLeave"
    @focusin="onFocus"
    @focusout="onBlur"
    @click.capture="onPress"
  >
    <IconButton v-if="open" :icon="LayoutGrid" :label="phrases.ui.allJobs" :active="workspace.overview" @click="showAll" @pointerenter="pointed = null" />
    <button
      v-for="desk in desks"
      :key="desk.id"
      type="button"
      class="face flex items-center rounded-full"
      :class="{ 'is-asking': moodOf(desk) === 'asks', 'is-here': workspace.isHere(desk) }"
      :aria-label="`${nameOf(desk)}: ${titleFor(desk)}. ${phrases.moods[moodOf(desk)]}`"
      :aria-current="workspace.isHere(desk) || undefined"
      @click="choose(desk, $event)"
      @pointerenter="pointed = desk.id"
      @focus="pointed = desk.id"
    >
      <span class="relative">
        <MimoFace :color="desk.color" class="portrait" />
        <span v-if="MARKS[moodOf(desk)]" class="mark" :class="MARKS[moodOf(desk)]" aria-hidden="true">
          <template v-if="open">
            <Check v-if="moodOf(desk) === 'done'" :size="10" :stroke-width="3.5" />
            <template v-else>{{ moodOf(desk) === 'asks' ? '?' : moodOf(desk) === 'shows' ? desk.toShow.length : '!' }}</template>
          </template>
        </span>
      </span>
      <span v-if="open && workspace.isHere(desk)" class="max-w-[180px] truncate pr-3.5 pl-2 text-[13.5px] text-violet max-sm:hidden">{{ titleFor(desk) }}</span>
    </button>
    <IconButton v-if="open" :icon="Plus" :label="nextColor ? phrases.ui.newJob : phrases.allBusy" :disabled="!nextColor" :active="workspace.popover === 'desk'" @click="workspace.togglePopover('desk')" @pointerenter="pointed = null" />

    <Transition name="pop">
      <p v-if="open && about" class="pointer-events-none absolute top-full left-1/2 mt-2 w-max max-w-[min(440px,90vw)] -translate-x-1/2 truncate rounded-full bg-ink px-3.5 py-1.5 text-[13px] text-paper" aria-hidden="true">
        {{ nameOf(about) }} · {{ titleFor(about) }} · {{ phrases.moods[moodOf(about)] }}
      </p>
    </Transition>
  </nav>
</template>

<style scoped>
/* The glass has an edge. Without the bar that would show as a ring around nothing. */
.bar { padding: 14px 12px; }
.bar.is-open { gap: 6px; padding: 6px; }

.portrait {
  width: 28px;
  height: 28px;
  border: 2px solid #fff;
  box-shadow: 0 3px 10px -3px rgb(84 66 104 / 0.4);
  transition: width 0.26s var(--ease-out-soft), height 0.26s var(--ease-out-soft);
}
.is-asking .portrait { width: 34px; height: 34px; }
.is-open .portrait { width: 40px; height: 40px; }
.is-here .portrait { box-shadow: 0 0 0 2px #fdfaf7, 0 0 0 3.5px var(--color-violet); }
.is-open .is-here { background: var(--color-mist); }
.is-open .is-here .portrait { box-shadow: none; }

.mark {
  position: absolute;
  top: -2px;
  right: -2px;
  display: grid;
  place-items: center;
  width: 10px;
  height: 10px;
  border: 2px solid #fdfaf7;
  border-radius: 999px;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
.is-open .mark { top: -4px; right: -4px; width: 19px; height: 19px; }

@media (prefers-reduced-motion: reduce) { .portrait { transition: none; } }
</style>
