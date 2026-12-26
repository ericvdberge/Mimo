<script setup lang="ts" generic="T extends string | number">
/** A small segmented control. */
defineProps<{ label: string; options: { value: T; label: string }[] }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <fieldset>
    <legend class="mb-2 text-[13px] text-soft">{{ label }}</legend>
    <div class="flex rounded-full bg-ink/5 p-[3px]">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="flex-1 rounded-full px-3 py-1.5 text-[13px] whitespace-nowrap transition-[background-color,color,box-shadow] duration-200"
        :class="model === option.value ? 'bg-paper text-ink shadow-[0_1px_3px_rgb(84_66_104/0.16)]' : 'text-soft hover:text-ink'"
        :aria-pressed="model === option.value"
        @click="model = option.value"
      >
        {{ option.label }}
      </button>
    </div>
  </fieldset>
</template>
