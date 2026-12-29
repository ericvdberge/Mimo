import type { PartUpdate } from '#shared/companion'
import type { Walk } from '#shared/review'

/**
 * A sample to go through together: the pull request behind the watering flow of
 * Moss. The patches are what git and `server/utils/division.ts` make of it, so
 * they are not something to edit by hand.
 */

const HOLD = `diff --git a/components/WateringSheet.vue b/components/WateringSheet.vue
index 6c3ec6e..7bce8e2 100644
--- a/components/WateringSheet.vue
+++ b/components/WateringSheet.vue
@@ -5,13 +6,8 @@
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
-}
-
-async function save() {
@@ -19,7 +14,25 @@
+// Letting go is what finishes a pour, so nobody overwaters by accident.
+async function release() {
+  stop()
~  if (amount.value < MIN_POUR) return
~  await journal.add(props.plant.id, amount.value)
   emit('watered', amount.value)
 }
+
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
index 0000000..ede19b8
--- /dev/null
+++ b/composables/usePour.ts
@@ -0,0 +1,28 @@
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
+  function stop() {
+    isPouring.value = false
+    pause()
+  }
+
+  return { amount, isPouring, start, stop }
+}
diff --git a/components/WaterLevel.vue b/components/WaterLevel.vue
new file mode 100644
index 0000000..ce2b945
--- /dev/null
+++ b/components/WaterLevel.vue
@@ -0,0 +1,8 @@
+<script setup lang="ts">
+const props = defineProps<{ value: number; goal: number }>()
+const level = computed(() => Math.min(1, props.value / props.goal))
+</script>
+
+<template>
+  <span class="level" :style="{ transform: \`scaleY(\${level})\` }" />
+</template>
diff --git a/tests/watering.spec.ts b/tests/watering.spec.ts
index 5cf98e4..b8e7310 100644
--- a/tests/watering.spec.ts
+++ b/tests/watering.spec.ts
@@ -1,7 +1,11 @@
 import { describe, expect, it } from 'vitest'
 
 describe('watering', () => {
-  it('records it in the journal', async () => {
+  it('records the amount in the journal', async () => {
     const sheet = await mountSheet({ thirst: 0.3 })
-    await sheet.get('.pour').trigger('click')
-    expect(journal.last()).toBeDefined()
+    await holdFor(sheet.get('.pour'), 700)
+    expect(journal.last()?.amount).toBeCloseTo(0.3, 1)
+  })
~
~  it('ignores an accidental tap', async () => {
~    const sheet = await mountSheet({ thirst: 0.3 })
`

const TAP = `diff --git a/components/WateringSheet.vue b/components/WateringSheet.vue
index 6c3ec6e..7bce8e2 100644
--- a/components/WateringSheet.vue
+++ b/components/WateringSheet.vue
@@ -1,4 +1,5 @@
 <script setup lang="ts">
+import { MIN_POUR } from '~/shared/journal'
 import type { Plant } from '~/shared/plant'
 
 const props = defineProps<{ plant: Plant }>()
@@ -19,2 +14,7 @@
~// Letting go is what finishes a pour, so nobody overwaters by accident.
~async function release() {
~  stop()
+  if (amount.value < MIN_POUR) return
~  await journal.add(props.plant.id, amount.value)
   emit('watered', amount.value)
 }
diff --git a/shared/journal.ts b/shared/journal.ts
index 74acc35..14b1c70 100644
--- a/shared/journal.ts
+++ b/shared/journal.ts
@@ -4,2 +6,5 @@
   at: string
 }
~
+/** Anything less was a tap, not a pour. Litres. */
+export const MIN_POUR = 0.05
diff --git a/tests/watering.spec.ts b/tests/watering.spec.ts
index 5cf98e4..b8e7310 100644
--- a/tests/watering.spec.ts
+++ b/tests/watering.spec.ts
@@ -8,2 +6,10 @@
~    await holdFor(sheet.get('.pour'), 700)
~    expect(journal.last()?.amount).toBeCloseTo(0.3, 1)
~  })
+
+  it('ignores an accidental tap', async () => {
+    const sheet = await mountSheet({ thirst: 0.3 })
+    await holdFor(sheet.get('.pour'), 40)
+    expect(journal.last()).toBeUndefined()
   })
 })
`

const JOURNAL = `diff --git a/shared/journal.ts b/shared/journal.ts
index 74acc35..14b1c70 100644
--- a/shared/journal.ts
+++ b/shared/journal.ts
@@ -1,5 +1,10 @@
 export interface Entry {
   id: string
   plant: string
+  /** Litres. */
+  amount: number
   at: string
 }
+
~/** Anything less was a tap, not a pour. Litres. */
~export const MIN_POUR = 0.05
diff --git a/composables/useJournal.ts b/composables/useJournal.ts
index a6198e9..8e46bda 100644
--- a/composables/useJournal.ts
+++ b/composables/useJournal.ts
@@ -3,8 +3,8 @@ import type { Entry } from '~/shared/journal'
 export function useJournal() {
   const entries = useState<Entry[]>('journal', () => [])
 
-  async function add(plant: string) {
-    const entry = await $fetch<Entry>('/api/journal', { method: 'POST', body: { plant } })
+  async function add(plant: string, amount: number) {
+    const entry = await $fetch<Entry>('/api/journal', { method: 'POST', body: { plant, amount } })
     entries.value.unshift(entry)
   }
 
diff --git a/server/api/journal.post.ts b/server/api/journal.post.ts
index 7011df3..fe732a4 100644
--- a/server/api/journal.post.ts
+++ b/server/api/journal.post.ts
@@ -1,4 +1,4 @@
 export default defineEventHandler(async (event) => {
-  const { plant } = await readBody(event)
-  return db.journal.create({ plant, at: new Date() })
+  const { plant, amount } = await readBody(event)
+  return db.journal.create({ plant, amount, at: new Date() })
 })
diff --git a/components/WateringSheet.vue b/components/WateringSheet.vue
index 6c3ec6e..7bce8e2 100644
--- a/components/WateringSheet.vue
+++ b/components/WateringSheet.vue
@@ -10,1 +11,3 @@
~  rate: 0.42,
~})
 
@@ -18,3 +14,8 @@
-  await journal.add(props.plant.id)
~// Letting go is what finishes a pour, so nobody overwaters by accident.
~async function release() {
~  stop()
~  if (amount.value < MIN_POUR) return
+  await journal.add(props.plant.id, amount.value)
   emit('watered', amount.value)
 }
~
`

const TIDY = `diff --git a/assets/can.svg b/public/icons/can.svg
similarity index 100%
rename from assets/can.svg
rename to public/icons/can.svg
diff --git a/package-lock.json b/package-lock.json
index 6f5aa04..537ed32 100644
--- a/package-lock.json
+++ b/package-lock.json
`

const HOLD_FIXED = `diff --git a/components/WateringSheet.vue b/components/WateringSheet.vue
index 6c3ec6e..8304056 100644
--- a/components/WateringSheet.vue
+++ b/components/WateringSheet.vue
@@ -5,13 +6,14 @@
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
+// The button keeps hearing the pointer, also when it slides off.
+function hold(event: PointerEvent) {
+  (event.currentTarget as Element).setPointerCapture(event.pointerId)
+  start()
 }
 
-async function save() {
@@ -19,7 +20,25 @@
+// Letting go is what finishes a pour, so nobody overwaters by accident.
+async function release() {
+  stop()
~  if (amount.value < MIN_POUR) return
~  await journal.add(props.plant.id, amount.value)
   emit('watered', amount.value)
 }
+
+const label = computed(() =>
+  isPouring.value ? 'Let go when it looks right' : 'Hold to water',
+)
 </script>
 
 <template>
-  <button class="pour" @click="pour">Water</button>
+  <button
+    class="pour"
+    :aria-label="label"
+    @pointerdown="hold"
+    @pointerup="release"
+    @pointercancel="stop"
+  >
+    <WaterLevel :value="amount" :goal="plant.thirst" />
+    {{ label }}
+  </button>
 </template>
diff --git a/composables/usePour.ts b/composables/usePour.ts
new file mode 100644
index 0000000..ede19b8
--- /dev/null
+++ b/composables/usePour.ts
@@ -0,0 +1,28 @@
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
+  function stop() {
+    isPouring.value = false
+    pause()
+  }
+
+  return { amount, isPouring, start, stop }
+}
diff --git a/components/WaterLevel.vue b/components/WaterLevel.vue
new file mode 100644
index 0000000..ce2b945
--- /dev/null
+++ b/components/WaterLevel.vue
@@ -0,0 +1,8 @@
+<script setup lang="ts">
+const props = defineProps<{ value: number; goal: number }>()
+const level = computed(() => Math.min(1, props.value / props.goal))
+</script>
+
+<template>
+  <span class="level" :style="{ transform: \`scaleY(\${level})\` }" />
+</template>
diff --git a/tests/watering.spec.ts b/tests/watering.spec.ts
index 5cf98e4..b8e7310 100644
--- a/tests/watering.spec.ts
+++ b/tests/watering.spec.ts
@@ -1,7 +1,11 @@
 import { describe, expect, it } from 'vitest'
 
 describe('watering', () => {
-  it('records it in the journal', async () => {
+  it('records the amount in the journal', async () => {
     const sheet = await mountSheet({ thirst: 0.3 })
-    await sheet.get('.pour').trigger('click')
-    expect(journal.last()).toBeDefined()
+    await holdFor(sheet.get('.pour'), 700)
+    expect(journal.last()?.amount).toBeCloseTo(0.3, 1)
+  })
~
~  it('ignores an accidental tap', async () => {
~    const sheet = await mountSheet({ thirst: 0.3 })
`

const WALK: Omit<Walk, 'id'> = {
  name: 'PR 12',
  isDemo: true,
  pull: { number: 12, title: 'Hold to water', url: '', host: 'github', canSend: false },
  live: true,
  files: 9,
  before: {
    line: 'One tap, and the plant got everything at once.',
    steps: [
      { icon: 'person', who: 'You', does: 'tap the button by accident' },
      { icon: 'button', who: 'The button', does: 'pours the full amount' },
      { icon: 'file', who: 'The journal', does: 'only says that you watered' },
      { icon: 'message', who: 'Your fern', does: 'is standing in water', trouble: true },
    ],
  },
  after: {
    line: 'Water runs while you hold on, and the journal knows how much.',
    steps: [
      { icon: 'person', who: 'You', does: 'hold the button down' },
      { icon: 'button', who: 'The button', does: 'pours until you let go' },
      { icon: 'file', who: 'The journal', does: 'writes down how much' },
      { icon: 'message', who: 'Your fern', does: 'got just enough' },
    ],
  },
  parts: [
    {
      id: 1,
      title: 'Hold the button to water',
      goal: 'Water runs for as long as you hold the button, and you see the level rise.',
      focus: 3,
      files: ['components/WateringSheet.vue', 'composables/usePour.ts', 'components/WaterLevel.vue', 'tests/watering.spec.ts'],
      patch: HOLD,
      unread: {},
    },
    {
      id: 2,
      title: 'A short tap does nothing',
      goal: 'Touch the button by accident and nothing ends up in the journal.',
      focus: 2,
      files: ['components/WateringSheet.vue', 'shared/journal.ts', 'tests/watering.spec.ts'],
      patch: TAP,
      unread: {},
    },
    {
      id: 3,
      title: 'The journal remembers how much',
      goal: 'Every entry now says how much water went in, from the button down to the database.',
      focus: 2,
      files: ['shared/journal.ts', 'composables/useJournal.ts', 'server/api/journal.post.ts', 'components/WateringSheet.vue'],
      patch: JOURNAL,
      unread: {},
    },
    {
      id: 4,
      title: 'Tidying up',
      goal: 'An icon moved, and a package came along. Nothing to study.',
      focus: 1,
      files: ['public/icons/can.svg', 'package-lock.json'],
      patch: TIDY,
      unread: { 'package-lock.json': { why: 'generated', added: 2, removed: 1 } },
    },
  ],
  notes: [
    {
      part: 1,
      file: 'components/WateringSheet.vue',
      line: 32,
      code: '@pointerup="release"',
      above: '@pointerdown="start"',
      title: 'The can keeps pouring',
      text: 'Move the mouse off the button before you let go, and it never hears that you stopped. The water keeps running.',
    },
    {
      part: 3,
      file: 'server/api/journal.post.ts',
      line: 2,
      code: 'const { plant, amount } = await readBody(event)',
      above: 'export default defineEventHandler(async (event) => {',
      title: 'Any amount is accepted',
      text: 'The server takes whatever it gets, also less than nothing. Should it check?',
    },
  ],
}

let serial = 0

/** A fresh one each time, so what you ticked off before does not count. */
export const createDemoWalk = (): Walk => ({ id: `demo-walk-${++serial}`, ...structuredClone(WALK) })

/** The one note that Mimo can really act on in the sample. */
export const FIXABLE = WALK.notes[0]!.title
export const FIXED: PartUpdate[] = [{ id: 1, files: WALK.parts[0]!.files, patch: HOLD_FIXED, unread: {} }]
