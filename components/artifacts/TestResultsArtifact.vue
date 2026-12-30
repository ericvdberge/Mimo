<script setup lang="ts">
import { Check, Minus, X } from '@lucide/vue'
import type { TestResultsArtifact, TestStatus } from '#shared/artifact'

const phrases = usePhrases()
const props = defineProps<{ artifact: TestResultsArtifact; expanded: boolean; settled: boolean }>()

const cases = computed(() => props.artifact.data.suites.flatMap(s => s.cases))
const count = (status: TestStatus) => cases.value.filter(c => c.status === status).length
const passed = computed(() => count('passed'))
const failed = computed(() => count('failed'))
const skipped = computed(() => count('skipped'))
/** How much of a plan has a result. Tests in the code always have one. */
const checked = computed(() => passed.value + failed.value + skipped.value)
const timeOf = (ms: number) => (props.artifact.data.plan || ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`)
const duration = computed(() => timeOf(cases.value.reduce((sum, c) => sum + c.ms, 0)))

const onlyFailed = ref(false)
const suites = computed(() => onlyFailed.value
  ? props.artifact.data.suites
      .map(s => ({ ...s, cases: s.cases.filter(c => c.status === 'failed') }))
      .filter(s => s.cases.length)
  : props.artifact.data.suites)

const MARK: Record<TestStatus, { icon?: Component; tone: string }> = {
  passed: { icon: Check, tone: 'bg-sage-mist text-sage' },
  failed: { icon: X, tone: 'bg-rose-mist text-rose' },
  skipped: { icon: Minus, tone: 'bg-ink/6 text-soft' },
  waiting: { tone: 'open' },
  running: { tone: 'busy bg-lavender/35' },
}

const list = useTemplateRef<HTMLElement>('list')
const running = computed(() => cases.value.findIndex(c => c.status === 'running'))

/** The step Mimo is on, and whether all of it is in view. Mimo's hands can scale the panel, so this compares what is on screen. */
function findRunning() {
  const row = list.value?.querySelector<HTMLElement>('[aria-current=step]')
  if (!row || !list.value) return
  const box = list.value.getBoundingClientRect()
  const { top, bottom } = row.getBoundingClientRect()
  return { row, inView: top >= box.top && bottom <= box.bottom }
}

/** The list scrolls along with Mimo, until you scroll away to read something. Scroll back to that step and it goes along again. */
const following = ref(true)
let settling: ReturnType<typeof setTimeout> | undefined
function onScrolling() {
  following.value = false
  clearTimeout(settling)
  settling = setTimeout(() => { following.value = findRunning()?.inView ?? true }, 1000)
}
onBeforeUnmount(() => clearTimeout(settling))

watch([running, () => props.settled], () => {
  const step = findRunning()
  if (step && !step.inView && following.value) list.value!.scrollTo({ top: step.row.offsetTop - list.value!.clientHeight / 3, behavior: 'smooth' })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="px-3 pt-1">
      <div class="flex items-baseline justify-between gap-4">
        <p class="text-[24px] tracking-[-0.03em]">
          <span v-if="checked < cases.length" role="status">{{ phrases.testedOf(checked, cases.length) }}</span>
          <template v-else-if="failed">{{ phrases.failedOf(failed, cases.length) }}</template>
          <template v-else>{{ phrases.tally(passed, 0) }}</template>
        </p>
        <p class="text-[13px] text-soft tabular-nums">
          <template v-if="skipped">{{ phrases.skipped(skipped) }}, </template>{{ duration }}
        </p>
      </div>
      <div class="mt-3 flex h-1.5 overflow-hidden" :style="{ gap: `${Math.min(3, 100 / cases.length)}px` }" aria-hidden="true">
        <span
          v-for="(test, i) in cases"
          :key="i"
          class="tick flex-1 rounded-full"
          :class="{ passed: 'bg-[#9cc3a5]', failed: 'bg-[#d98a83]', skipped: 'bg-ink/12', waiting: 'bg-ink/6', running: 'bg-lavender' }[test.status]"
          :style="{ transitionDelay: settled ? `${i * 28}ms` : '0ms', transform: settled ? 'none' : 'scaleX(0)' }"
        />
      </div>
      <button v-if="failed" type="button" class="mt-3 rounded-full px-3 py-1.5 text-[13px] transition-colors" :class="onlyFailed ? 'bg-rose-mist text-rose' : 'bg-ink/5 text-soft hover:text-ink'" :aria-pressed="onlyFailed" @click="onlyFailed = !onlyFailed">
        {{ phrases.ui.onlyFailures }}
      </button>
    </div>

    <div ref="list" class="well scroll-quiet relative min-h-0 flex-1 overflow-y-auto px-3 py-2" tabindex="0" @wheel.passive="onScrolling" @scroll.passive="!following && onScrolling()" @touchmove.passive="onScrolling" @pointerup="onScrolling" @keyup="onScrolling" :aria-label="artifact.data.plan ? artifact.title : 'Test cases'">
      <details v-for="suite in suites" :key="suite.file" open class="group py-1">
        <summary v-show="!artifact.data.plan" class="cursor-pointer list-none truncate rounded-lg py-1 font-mono text-[12px] text-soft hover:text-ink">{{ suite.file }}</summary>
        <ul>
          <li v-for="(test, i) in suite.cases" :key="i" class="py-[5px]" :aria-current="test.status === 'running' ? 'step' : undefined">
            <div class="flex items-center gap-2.5">
              <span class="grid size-[18px] shrink-0 place-items-center rounded-full" :class="MARK[test.status].tone">
                <component :is="MARK[test.status].icon" v-if="MARK[test.status].icon" :size="11" :stroke-width="2.75" />
                <span class="sr-only">{{ phrases.ui[test.status] }}</span>
              </span>
              <span class="min-w-0 flex-1 text-[14px] leading-snug" :class="['skipped', 'waiting'].includes(test.status) && 'text-soft'">{{ test.name }}</span>
              <span v-if="test.status === 'passed' || test.status === 'failed'" class="font-mono text-[12px] text-soft tabular-nums">{{ timeOf(test.ms) }}</span>
            </div>
            <p v-if="test.note || (test.expect && !test.error)" class="mt-0.5 ml-7 text-[13px] leading-snug text-soft">{{ test.note ?? test.expect }}</p>
            <pre v-if="test.error" class="mt-2 mb-1 ml-7 rounded-xl bg-rose-mist/70 px-3 py-2.5 whitespace-pre-wrap text-[#7d3832]" :class="artifact.data.plan ? 'font-sans text-[13px] leading-snug' : 'font-mono text-[12px] leading-[1.55]'">{{ test.error }}</pre>
          </li>
        </ul>
      </details>
    </div>
  </div>
</template>

<style scoped>
.tick { transform-origin: left; transition: transform 0.5s var(--ease-out-soft); }
.open { box-shadow: inset 0 0 0 1.5px var(--color-line); }
.busy::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-violet);
  animation: breathe 1.6s ease-in-out infinite;
}
@keyframes breathe { 50% { transform: scale(0.6); } }
@media (prefers-reduced-motion: reduce) { .busy::before { animation: none; } }
summary::-webkit-details-marker { display: none; }
</style>
