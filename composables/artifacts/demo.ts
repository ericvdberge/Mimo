import type { Artifact, ArtifactType, TestCase, TestResultsData } from '#shared/artifact'

/**
 * Sample content for the demo. It all belongs to one imaginary project, Moss, a
 * plant-care journal, so the pieces make sense next to each other.
 */

const PATCH = `diff --git a/components/WateringSheet.vue b/components/WateringSheet.vue
index 4b1f0c2..9e7da31 100644
--- a/components/WateringSheet.vue
+++ b/components/WateringSheet.vue
@@ -8,21 +8,33 @@ const props = defineProps<{ plant: Plant }>()
 const emit = defineEmits<{ watered: [amount: number] }>()
 
 const journal = useJournal()
-const amount = ref(0)
-const isPouring = ref(false)
+const { amount, isPouring, start, stop } = usePour({
+  target: () => props.plant.thirst,
+  rate: 0.42,
+})
 
-function pour() {
-  isPouring.value = true
-  amount.value = props.plant.thirst
-  save()
+// Letting go is what finishes a pour, so nobody overwaters by accident.
+async function release() {
+  stop()
+  if (amount.value < MIN_POUR) return
+  await journal.add(props.plant.id, amount.value)
+  emit('watered', amount.value)
 }
 
-async function save() {
-  await journal.add(props.plant.id, amount.value)
-  emit('watered', amount.value)
-}
+const label = computed(() =>
+  isPouring.value ? 'Let go when it looks right' : 'Hold to water',
+)
 </script>
 
 <template>
-  <button class="pour" @click="pour">Water</button>
+  <button
+    class="pour"
+    :aria-label="label"
+    @pointerdown="start"
+    @pointerup="release"
+    @pointercancel="stop"
+  >
+    <WaterLevel :value="amount" :goal="plant.thirst" />
+    {{ label }}
+  </button>
 </template>
diff --git a/composables/usePour.ts b/composables/usePour.ts
new file mode 100644
index 0000000..c03ab57
--- /dev/null
+++ b/composables/usePour.ts
@@ -0,0 +1,24 @@
+interface PourOptions {
+  target: () => number
+  /** Litres per second while the button is held. */
+  rate: number
+}
+
+export function usePour({ target, rate }: PourOptions) {
+  const amount = ref(0)
+  const isPouring = ref(false)
+
+  const { pause, resume } = useRafFn(({ delta }) => {
+    const next = amount.value + (rate * delta) / 1000
+    amount.value = Math.min(next, target() * 1.2)
+  }, { immediate: false })
+
+  function start() {
+    amount.value = 0
+    isPouring.value = true
+    resume()
+  }
+
+  function stop() { isPouring.value = false; pause() }
+  return { amount, isPouring, start, stop }
+}
diff --git a/docs/watering.md b/docs/watering.md
new file mode 100644
index 0000000..5d1c2ae
--- /dev/null
+++ b/docs/watering.md
@@ -0,0 +1,22 @@
+# Hold to water
+
+Watering works by **pressing and holding**. Let go when it looks right.
+
+| Plant | Thirst | Hold for |
+| --- | --- | ---: |
+| Fern | 0.30 l | 0.7 s |
+| Monstera | 0.45 l | 1.1 s |
+
+## Good to know
+
+- [x] A tap that is too short does nothing
+- [x] It never pours past 120% of the goal
+- [ ] Buzz when the goal is reached
+
+> A phone call in the middle of a pour throws the water away.
+
+The speed is set in \`usePour\`:
+
+\`\`\`ts
+usePour({ target: () => plant.thirst, rate: 0.42 })
+\`\`\`
diff --git a/tests/watering.spec.ts b/tests/watering.spec.ts
index 71d02ae..f5be840 100644
--- a/tests/watering.spec.ts
+++ b/tests/watering.spec.ts
@@ -14,6 +14,12 @@ describe('watering', () => {
   it('records the amount in the journal', async () => {
     const sheet = await mountSheet({ thirst: 0.3 })
-    await sheet.get('.pour').trigger('click')
+    await holdFor(sheet.get('.pour'), 700)
     expect(journal.last()?.amount).toBeCloseTo(0.3, 1)
   })
+
+  it('ignores an accidental tap', async () => {
+    const sheet = await mountSheet({ thirst: 0.3 })
+    await holdFor(sheet.get('.pour'), 40)
+    expect(journal.last()).toBeUndefined()
+  })
 })
`

const pass = (name: string, ms: number): TestCase => ({ name, status: 'passed', ms })

const PASSING_TESTS: TestResultsData = {
  command: 'vitest run',
  suites: [
    {
      file: 'tests/watering.spec.ts',
      cases: [
        pass('pours while the button is held', 212),
        pass('stops the moment you let go', 184),
        pass('records the amount in the journal', 96),
        pass('ignores an accidental tap', 41),
        pass('never pours past 120% of the goal', 238),
      ],
    },
    {
      file: 'tests/reminders.spec.ts',
      cases: [
        pass('moves the reminder after watering', 63),
        pass('skips plants that are still damp', 38),
        { name: 'vibrates when the goal is reached', status: 'skipped', ms: 0 },
      ],
    },
    {
      file: 'tests/shelf.spec.ts',
      cases: [
        pass('sorts the thirstiest plant first', 27),
        pass('keeps its order while you are pouring', 74),
        pass('shows an empty shelf kindly', 19),
      ],
    },
  ],
}

export const FAILING_TESTS: TestResultsData = {
  ...PASSING_TESTS,
  suites: PASSING_TESTS.suites.map((suite, i) => i !== 0
    ? suite
    : {
        ...suite,
        cases: suite.cases.map(test => test.name !== 'stops the moment you let go'
          ? test
          : {
              name: test.name,
              status: 'failed' as const,
              ms: 1204,
              error: 'AssertionError: expected 0.41 to be close to 0.28\n  at tests/watering.spec.ts:31:26\n\nstop() never ran: pointerup fired outside the button.',
            }),
      }),
}

const step = (name: string, expect: string, note: string, ms: number) => ({ name, expect, note, ms })

/** A test in the browser, and what comes of every step. */
const STEPS = [
  step('Open the plant shelf', 'Three plants, the thirstiest first', 'The fern is thirsty and comes first.', 1400),
  step('Open the fern', 'A sheet to water it opens', 'The sheet opens, with an empty glass.', 900),
  step('Tap the water button', 'A short tap does nothing', 'The glass stays empty.', 700),
  step('Hold the button until it is full', 'The glass fills up while you hold', 'It fills up, and stops when I let go.', 2600),
  step('Go back to the shelf', 'The fern is not thirsty any more', 'The fern has moved to the end.', 1100),
]

/** That plan while Mimo is on step `at`, counted from 0. Past the last one, it is done. */
export function createDemoPlan(id: string, at: number): Artifact {
  const cases = STEPS.map(({ name, expect, note, ms }, i): TestCase =>
    i < at ? { name, expect, note, ms, status: 'passed' } : { name, expect, ms: 0, status: i === at ? 'running' : 'waiting' })
  return { id, type: 'test-results', title: 'Watering a plant', detail: 'Moss', isDemo: true, data: { command: '', plan: true, suites: [{ file: 'Watering a plant', cases }] } }
}
export const PLAN_LENGTH = STEPS.length

/** What there is a sample of. The panels of a walk belong together, so those are in `demo-walk.ts`. */
export type SampleType = Exclude<ArtifactType, 'story' | 'parts'>

const LIBRARY: { [T in SampleType]: Omit<Extract<Artifact, { type: T }>, 'id'> } = {
  'video': {
    type: 'video',
    title: 'Watering flow',
    detail: 'Moss',
    isDemo: true,
    data: {
      sources: [
        { src: '/demo/watering-flow.mp4', type: 'video/mp4' },
        { src: '/demo/watering-flow.webm', type: 'video/webm' },
      ],
      poster: '/demo/watering-flow.webp',
      chapters: [
        { at: 0, label: 'Three thirsty plants' },
        { at: 1.6, label: 'Hold to water' },
        { at: 5.1, label: 'A tap does nothing' },
        { at: 10.3, label: 'All watered' },
      ],
    },
  },
  'git-diff': {
    type: 'git-diff',
    title: 'Hold to water',
    detail: 'feat/hold-to-water',
    isDemo: true,
    data: { branch: 'feat/hold-to-water', message: 'Hold to water', patch: PATCH },
  },
  'screenshot': {
    type: 'screenshot',
    title: 'Plant shelf',
    detail: 'Moss, desktop',
    isDemo: true,
    data: {
      src: '/demo/plant-shelf.webp',
      alt: 'The Moss plant shelf with three plant cards. The fern is the thirstiest and comes first.',
      width: 1920,
      height: 1200,
    },
  },
  'test-results': {
    type: 'test-results',
    title: 'Test run',
    detail: 'vitest run',
    isDemo: true,
    data: PASSING_TESTS,
  },
  'review': {
    type: 'review',
    title: 'Review',
    detail: 'feat/hold-to-water',
    isDemo: true,
    data: {
      comments: [
        {
          id: 'short-tap',
          file: 'components/WateringSheet.vue',
          line: 19,
          code: 'if (amount.value < MIN_POUR) return',
          status: 'fixed',
          messages: [
            { by: 'mimo', text: 'After a tap that is too short, the level keeps showing a few drops, as if you did pour something.' },
            { by: 'mimo', text: 'It goes back to empty now.' },
          ],
        },
        {
          id: 'keyboard',
          file: 'components/WateringSheet.vue',
          line: 33,
          code: '@pointerdown="start"',
          status: 'fixed',
          messages: [
            { by: 'mimo', text: 'With a keyboard you can’t water anything any more. The old button did react to Enter.' },
            { by: 'mimo', text: 'Holding the space bar pours too. Added a test for it.' },
          ],
        },
        {
          id: 'phone-call',
          file: 'components/WateringSheet.vue',
          line: 35,
          code: '@pointercancel="stop"',
          status: 'open',
          messages: [
            { by: 'mimo', text: 'A phone call in the middle of a pour throws the water away. Should it count as watered?' },
          ],
        },
      ],
    },
  },
  'live-preview': {
    type: 'live-preview',
    title: 'Live preview',
    detail: 'Moss',
    isDemo: true,
    data: { src: '/demo/moss.html', label: 'moss.local' },
  },
  'activity': {
    type: 'activity',
    title: 'What I’ve been doing',
    isDemo: true,
    data: {
      steps: [
        { label: 'Read the watering sheet', detail: 'components/WateringSheet.vue', status: 'done', time: '10:02' },
        { label: 'Moved pouring into its own composable', detail: 'composables/usePour.ts', status: 'done', time: '10:09' },
        { label: 'Swapped tap for press and hold', status: 'done', time: '10:14' },
        { label: 'Checking it on a small screen', status: 'active' },
        { label: 'Write the release note', status: 'queued' },
      ],
    },
  },
}

let serial = 0

/** A fresh copy each time, so several of the same kind can be on stage together. */
export function createDemoArtifact(type: SampleType, data?: TestResultsData): Artifact {
  const artifact = { id: `demo-${type}-${++serial}`, ...LIBRARY[type] } as Artifact
  if (data && artifact.type === 'test-results') return { ...artifact, data }
  // You can answer these, so every copy needs comments of its own.
  if (artifact.type === 'review') return { ...artifact, data: { comments: artifact.data.comments.map(comment => ({ ...comment, id: `${artifact.id}-${comment.id}`, messages: [...comment.messages] })) } }
  return artifact
}
