<script setup lang="ts">
import DOMPurify from 'dompurify'
import type { DiffFile } from '#shared/diff'
import { insideProject, renderMarkdown, textOf } from '#shared/markdown'

/** A markdown file from the changes, the way it is meant to be read. */
const props = defineProps<{
  file: DiffFile
  /** Where the rest of the file is. Samples have none. */
  project?: string
  /** The review it belongs to, which may be about another version than the folder holds. */
  walk?: string
  /** True when the folder holds something else, so nothing in here can be changed. */
  fixed?: boolean
}>()
const emit = defineEmits<{ tick: [line: number, done: boolean, undo: () => void] }>()

const phrases = usePhrases()

/**
 * The text can come from anyone who opens a pull request, and this page can give
 * Mimo work to do. So only what makes up a page of text gets through: no scripts,
 * no styles or class names that could dress up as part of the app, no forms.
 */
const ALLOWED_TAGS = ['a', 'abbr', 'b', 'blockquote', 'br', 'center', 'code', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'samp', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'var']
const ALLOWED_ATTR = ['align', 'alt', 'colspan', 'data-changed', 'data-done', 'data-task', 'height', 'href', 'open', 'rowspan', 'src', 'start', 'title', 'width']

const addressOf = (path: string) => `/api/projects/${props.project}/file?${new URLSearchParams({ path, ...(props.walk && { walk: props.walk }) })}`

function clean(html: string) {
  // This stays outside the page, so nothing in it loads before it has been looked at.
  const body = DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM: true })
  if (!body) return ''
  for (const link of body.querySelectorAll('a')) {
    // Anything but the web is not a page here, so following it would only leave the app.
    if (!/^https?:/i.test(link.getAttribute('href') ?? '')) link.removeAttribute('href')
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  }
  for (const image of body.querySelectorAll('img')) {
    const path = props.project && insideProject(props.file.path, image.getAttribute('src') ?? '')
    // Loading a picture from the web tells its owner that you are reading this.
    if (path) image.src = addressOf(path)
    else image.replaceWith(image.alt)
  }
  for (const task of body.querySelectorAll<HTMLElement>('[data-task]')) {
    const box = body.ownerDocument.createElement('input')
    box.type = 'checkbox'
    box.dataset.task = task.dataset.task
    box.toggleAttribute('checked', task.dataset.done !== undefined)
    box.disabled = !canTick.value
    box.setAttribute('aria-label', task.parentElement?.textContent?.trim() ?? '')
    task.replaceWith(box)
  }
  return body.innerHTML
}

/** The changes together with the whole file, once that is here. They only change together, so nothing jumps in between. */
const loaded = shallowRef<{ file: DiffFile; text: string | null }>()
watch(() => props.file, async (file) => {
  const text = props.project ? await $fetch<string>(addressOf(file.path), { responseType: 'text' }).catch(() => null) : null
  if (file === props.file) loaded.value = { file, text }
}, { immediate: true })

const shown = computed(() => loaded.value && textOf(loaded.value.file, loaded.value.text))
/** Tasks can be ticked in what the folder holds. In a sample there is only the diff, and that will do. */
const canTick = computed(() => (props.project ? !!shown.value?.whole && !props.fixed : props.file.isNew))
/** In a new file everything is new, so nothing in it is marked. */
const page = computed(() => shown.value && clean(renderMarkdown(shown.value.text, props.file.isNew ? undefined : shown.value.changed)))

function onChange({ target }: Event) {
  const box = target as HTMLInputElement
  emit('tick', Number(box.dataset.task), box.checked, () => { box.checked = !box.checked })
}
</script>

<template>
  <div v-if="shown" class="px-6 py-3 font-sans">
    <p v-if="!shown.whole && !file.isNew" class="pb-3 text-[13px] text-soft">{{ phrases.ui.passages }}</p>
    <article class="page" @change="onChange" v-html="page" />
  </div>
</template>

<style scoped>
.page { max-width: 720px; margin-inline: auto; font-size: 15px; line-height: 1.6; overflow-wrap: break-word; }
.page :deep(> :first-child) { margin-top: 0; }
.page :deep(:is(p, ul, ol, blockquote, pre, table, dl, details)) { margin-block: 0.8em; }
.page :deep(:is(h1, h2, h3, h4, h5, h6)) { margin: 1.5em 0 0.5em; font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; }
.page :deep(h1) { font-size: 1.75em; }
.page :deep(h2) { font-size: 1.35em; }
.page :deep(h3) { font-size: 1.13em; }
.page :deep(ul) { padding-left: 1.5em; list-style: disc; }
.page :deep(ol) { padding-left: 1.5em; list-style: decimal; }
.page :deep(li) { margin-block: 0.25em; }
.page :deep(li:has(> p > input)) { list-style: none; }
.page :deep(input) { width: 15px; height: 15px; margin: 0 5px 0 -20px; vertical-align: -2px; accent-color: var(--color-violet); }
.page :deep(input:enabled) { cursor: pointer; }
.page :deep(li > :is(p, ul, ol)) { margin-block: 0.25em; }
.page :deep(a[href]) { color: var(--color-violet); text-decoration: underline; text-underline-offset: 2px; }
.page :deep(blockquote) { padding-left: 1em; border-left: 3px solid var(--color-lavender); color: var(--color-soft); }
.page :deep(:is(code, kbd, samp)) { padding: 0.12em 0.36em; border-radius: 5px; background: rgb(46 41 53 / 0.06); font-family: var(--font-mono); font-size: 0.86em; }
.page :deep(pre) { padding: 0.8em 1em; border-radius: 10px; background: rgb(46 41 53 / 0.05); overflow-x: auto; line-height: 1.5; }
.page :deep(pre code) { padding: 0; background: none; }
.page :deep(table) { display: block; width: fit-content; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
.page :deep(:is(th, td)) { padding: 0.4em 0.8em; border: 1px solid var(--color-line); }
.page :deep(th) { font-weight: 600; }
.page :deep(img) { display: inline-block; max-width: 100%; border-radius: 6px; }
.page :deep(hr) { margin-block: 1.6em; border-color: var(--color-line); }
.page :deep(:is(p, h1, h2, h3, h4, h5, h6)[data-changed]), .page :deep(pre:has(> [data-changed])) { margin-left: -13px; border-left: 3px solid var(--color-sage); border-radius: 0 6px 6px 0; background: rgb(79 138 98 / 0.12); }
.page :deep(:is(p, h1, h2, h3, h4, h5, h6)[data-changed]) { padding-left: 10px; }
.page :deep(li > p[data-changed]) { margin-left: -6px; padding-left: 6px; border-left: 0; border-radius: 6px; }
.page :deep(tr[data-changed]) { background: rgb(79 138 98 / 0.12); }
</style>
