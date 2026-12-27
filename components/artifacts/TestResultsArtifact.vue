<script setup lang="ts">
import { Check, Minus, X } from '@lucide/vue'
import type { TestResultsArtifact, TestStatus } from '~/types/artifact'

const phrases = usePhrases()
const props = defineProps<{ artifact: TestResultsArtifact; expanded: boolean; settled: boolean }>()

const cases = computed(() => props.artifact.data.suites.flatMap(s => s.cases))
const count = (status: TestStatus) => cases.value.filter(c => c.status === status).length
const passed = computed(() => count('passed'))
const failed = computed(() => count('failed'))
const skipped = computed(() => count('skipped'))
const duration = computed(() => {
  const ms = cases.value.reduce((sum, c) => sum + c.ms, 0)
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
})

const onlyFailed = ref(false)
const suites = computed(() => onlyFailed.value
  ? props.artifact.data.suites
      .map(s => ({ ...s, cases: s.cases.filter(c => c.status === 'failed') }))
      .filter(s => s.cases.length)
  : props.artifact.data.suites)

const MARK: Record<TestStatus, { icon: Component; tone: string }> = {
  passed: { icon: Check, tone: 'bg-sage-mist text-sage' },
  failed: { icon: X, tone: 'bg-rose-mist text-rose' },
  skipped: { icon: Minus, tone: 'bg-ink/6 text-soft' },
}
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="px-3 pt-1">
      <div class="flex items-baseline justify-between gap-4">
        <p class="text-[24px] tracking-[-0.03em]">
          <template v-if="failed">{{ phrases.failedOf(failed, cases.length) }}</template>
          <template v-else>{{ phrases.tally(passed, 0) }}</template>
        </p>
        <p class="text-[13px] text-soft tabular-nums">
          <template v-if="skipped">{{ phrases.skipped(skipped) }}, </template>{{ duration }}
        </p>
      </div>
      <div class="mt-3 flex h-1.5 gap-[3px]" aria-hidden="true">
        <span
          v-for="(test, i) in cases"
          :key="i"
          class="tick flex-1 rounded-full"
          :class="{ passed: 'bg-[#9cc3a5]', failed: 'bg-[#d98a83]', skipped: 'bg-ink/12' }[test.status]"
          :style="{ transitionDelay: settled ? `${i * 28}ms` : '0ms', transform: settled ? 'none' : 'scaleX(0)' }"
        />
      </div>
      <button v-if="failed" type="button" class="mt-3 rounded-full px-3 py-1.5 text-[13px] transition-colors" :class="onlyFailed ? 'bg-rose-mist text-rose' : 'bg-ink/5 text-soft hover:text-ink'" :aria-pressed="onlyFailed" @click="onlyFailed = !onlyFailed">
        {{ phrases.ui.onlyFailures }}
      </button>
    </div>

    <div class="well scroll-quiet min-h-0 flex-1 overflow-y-auto px-3 py-2" tabindex="0" aria-label="Test cases">
      <details v-for="suite in suites" :key="suite.file" open class="group py-1">
        <summary class="cursor-pointer list-none truncate rounded-lg py-1 font-mono text-[12px] text-soft hover:text-ink">{{ suite.file }}</summary>
        <ul>
          <li v-for="test in suite.cases" :key="test.name" class="py-[5px]">
            <div class="flex items-center gap-2.5">
              <span class="grid size-[18px] shrink-0 place-items-center rounded-full" :class="MARK[test.status].tone">
                <component :is="MARK[test.status].icon" :size="11" :stroke-width="2.75" />
                <span class="sr-only">{{ phrases.ui[test.status] }}</span>
              </span>
              <span class="min-w-0 flex-1 text-[14px] leading-snug" :class="test.status === 'skipped' && 'text-soft'">{{ test.name }}</span>
              <span v-if="test.status !== 'skipped'" class="font-mono text-[12px] text-soft tabular-nums">{{ test.ms }}ms</span>
            </div>
            <pre v-if="test.error" class="mt-2 mb-1 ml-7 rounded-xl bg-rose-mist/70 px-3 py-2.5 font-mono text-[12px] leading-[1.55] whitespace-pre-wrap text-[#7d3832]">{{ test.error }}</pre>
          </li>
        </ul>
      </details>
    </div>
  </div>
</template>

<style scoped>
.tick { transform-origin: left; transition: transform 0.5s var(--ease-out-soft); }
summary::-webkit-details-marker { display: none; }
</style>
