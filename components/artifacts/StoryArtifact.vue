<script setup lang="ts">
import { ArrowRight, Bot, Check, CircleCheck, Clock, CodeXml, Database, FileText, FlaskConical, ListOrdered, Lock, MessageSquare, Monitor, MousePointerClick, Network, RotateCcw, Server, UserRound, X } from '@lucide/vue'
import type { Component } from 'vue'
import type { StoryArtifact } from '#shared/artifact'
import type { SceneIcon } from '#shared/review'

/** What a set of changes is about, as a short film: how it was, and how it is now. */
const props = defineProps<{ artifact: StoryArtifact; expanded: boolean; settled: boolean }>()

const ICONS: Record<SceneIcon, Component> = {
  person: UserRound,
  screen: Monitor,
  button: MousePointerClick,
  message: MessageSquare,
  code: CodeXml,
  server: Server,
  database: Database,
  file: FileText,
  queue: ListOrdered,
  check: CircleCheck,
  lock: Lock,
  clock: Clock,
  network: Network,
  robot: Bot,
  test: FlaskConical,
}
/** Milliseconds per step, and how long a finished scene stays. */
const STEP = 1250
const HOLD = 2700

const phrases = usePhrases()
const mascot = useMascotStore()
const { showParts, storyDone } = useWalk()

const now = ref<'before' | 'after'>('before')
const scene = computed(() => props.artifact.data[now.value])
/** Goes up when a scene starts over, so its animations do too. */
const take = ref(0)
/** With less motion everything is simply there, and you turn the page yourself. */
const moving = computed(() => props.settled && !mascot.reducedMotion)
let cue: ReturnType<typeof setTimeout> | undefined

function play(which: 'before' | 'after', goOn: boolean) {
  clearTimeout(cue)
  now.value = which
  take.value++
  if (!goOn || !moving.value) return
  cue = setTimeout(() => {
    if (which === 'before') play('after', true)
    else storyDone(props.artifact.data.walk)
  }, scene.value.steps.length * STEP + HOLD)
}
watch(moving, moves => moves && play('before', true), { immediate: true })
onBeforeUnmount(() => clearTimeout(cue))
</script>

<template>
  <div class="@container flex h-full flex-col gap-2">
    <div class="flex items-center gap-1 pl-1">
      <button
        v-for="which in (['before', 'after'] as const)"
        :key="which"
        type="button"
        class="rounded-full px-3.5 py-1.5 text-[13.5px] transition-colors"
        :class="now === which ? (which === 'before' ? 'bg-rose-mist text-rose' : 'bg-sage-mist text-sage') : 'text-soft hover:bg-ink/5 hover:text-ink'"
        :aria-pressed="now === which"
        @click="play(which, false)"
      >
        {{ phrases.ui.scene[which] }}
      </button>
      <IconButton v-if="moving" size="sm" class="ml-auto" :icon="RotateCcw" :label="phrases.ui.playAgain" @click="play('before', true)" />
    </div>

    <div :key="take" class="well scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4 @min-[560px]:px-5" :class="{ moving }">
      <div class="my-auto space-y-6">
        <ol class="flex flex-col gap-4 @min-[400px]:flex-row @min-[400px]:gap-0">
          <li
            v-for="(step, i) in scene.steps"
            :key="i"
            class="step relative flex items-center gap-4 @min-[400px]:flex-1 @min-[400px]:flex-col @min-[400px]:gap-2.5 @min-[400px]:px-1.5 @min-[400px]:text-center"
            :style="{ '--at': `${i * STEP + 250}ms` }"
          >
            <span v-if="i" class="path absolute top-[21px] right-[calc(50%+28px)] hidden h-[3px] w-[calc(100%-56px)] rounded-full @min-[400px]:block @min-[560px]:top-[27px] @min-[560px]:right-[calc(50%+34px)] @min-[560px]:w-[calc(100%-68px)]" :class="step.trouble ? 'bg-rose/45' : 'bg-lavender'" aria-hidden="true" />
            <span class="medal relative grid size-11 shrink-0 place-items-center rounded-full @min-[560px]:size-14" :class="step.trouble ? 'trouble bg-rose text-white' : now === 'after' && i === scene.steps.length - 1 ? 'bg-sage text-white' : 'bg-mist text-violet'">
              <component :is="ICONS[step.icon]" class="size-5 @min-[560px]:size-6" :stroke-width="1.75" />
              <span v-if="step.trouble || (now === 'after' && i === scene.steps.length - 1)" class="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-paper shadow-sm" :class="step.trouble ? 'text-rose' : 'text-sage'">
                <component :is="step.trouble ? X : Check" :size="15" :stroke-width="3" />
              </span>
            </span>
            <span class="words min-w-0">
              <span class="block text-[14.5px] leading-tight font-medium">{{ step.who }}</span>
              <span class="mt-0.5 block text-[13px] leading-snug text-soft">{{ step.does }}</span>
            </span>
          </li>
        </ol>
        <p class="line text-[16px] leading-snug tracking-[-0.015em] text-balance @min-[400px]:text-center @min-[560px]:text-[18px]" :style="{ '--at': `${scene.steps.length * STEP + 100}ms` }">{{ scene.line }}</p>
      </div>
    </div>

    <div class="flex min-h-9 items-center justify-end px-1">
      <button type="button" class="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13.5px] text-violet transition-colors hover:bg-mist" @click="showParts(artifact.data.walk)">
        {{ phrases.ui.toParts }}<ArrowRight :size="15" :stroke-width="2" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.moving .medal { animation: pop 0.55s var(--ease-out-soft) var(--at) both; }
.moving .trouble { animation: pop 0.55s var(--ease-out-soft) var(--at) both, shake 0.45s ease-in-out calc(var(--at) + 0.55s); }
.moving .path { transform-origin: left; animation: reach 0.45s ease-in-out calc(var(--at) - 0.4s) both; }
.moving .words, .moving .line { animation: arrive 0.5s var(--ease-out-soft) calc(var(--at) + 0.12s) both; }
@keyframes pop { from { opacity: 0; transform: scale(0.4); } }
@keyframes reach { from { transform: scaleX(0); } }
@keyframes arrive { from { opacity: 0; transform: translateY(6px); } }
@keyframes shake { 20%, 60% { transform: translateX(-4px); } 40%, 80% { transform: translateX(4px); } }
</style>
