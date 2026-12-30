<script setup lang="ts">
import DOMPurify from 'dompurify'
import type { DiffFile } from '#shared/diff'
import { insideProject, passagesOf, renderMarkdown, slugOf, wholeOf } from '#shared/markdown'

/** A markdown file from the changes, the way it is meant to be read. */
const props = defineProps<{
  file: DiffFile
  /** Where the rest of the file is. Samples have none. */
  project?: string
  /** The review it belongs to, which may be about another version than the folder holds. */
  walk?: string
}>()

const phrases = usePhrases()

/**
 * The text can come from anyone who opens a pull request, and this page can give
 * Mimo work to do. So only what makes up a page of text gets through: no scripts,
 * no styles or class names that could dress up as part of the app, no forms.
 */
const ALLOWED_TAGS = ['a', 'abbr', 'b', 'blockquote', 'br', 'center', 'code', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'samp', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul', 'var']
const ALLOWED_ATTR = ['align', 'alt', 'colspan', 'data-changed', 'height', 'href', 'open', 'rowspan', 'src', 'start', 'title', 'width']

const addressOf = (path: string) => `/api/projects/${props.project}/file?${new URLSearchParams({ path, ...(props.walk && { walk: props.walk }) })}`

function clean(html: string) {
  // This stays outside the page, so nothing in it loads before it has been looked at.
  const body = DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM: true })
  if (!body) return ''
  for (const link of body.querySelectorAll('a')) {
    const href = link.getAttribute('href') ?? ''
    if (/^(https?:|mailto:)/i.test(href)) {
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    }
    // Other files are not pages here, so following a link to one would only leave the app.
    else if (!href.startsWith('#')) link.removeAttribute('href')
  }
  for (const image of body.querySelectorAll('img')) {
    const src = image.getAttribute('src') ?? ''
    const path = props.project && insideProject(props.file.path, src)
    if (path) {
      image.src = addressOf(path)
      continue
    }
    // Loading a picture from the web tells its owner that you are reading this.
    const name = image.alt || src.split('/').at(-1) || ''
    const stand = body.ownerDocument.createElement(/^https?:/i.test(src) && !image.closest('a') ? 'a' : 'span')
    stand.textContent = name
    if (stand.tagName === 'A') {
      stand.setAttribute('href', src)
      stand.setAttribute('target', '_blank')
      stand.setAttribute('rel', 'noopener noreferrer')
    }
    image.replaceWith(stand)
  }
  return body.innerHTML
}

/** The whole file, once it is here. */
const text = ref<string | null>(null)
const loading = ref(!!props.project)
let latest = 0
watch(() => props.file, async (file) => {
  if (!props.project) return
  const mine = ++latest
  const found = await $fetch<string>(addressOf(file.path), { responseType: 'text' }).catch(() => null)
  if (mine !== latest) return
  text.value = found
  loading.value = false
}, { immediate: true })

const whole = computed(() => (text.value === null ? null : wholeOf(props.file, text.value)))
/** In a new file everything is new, so nothing in it is marked. */
const passages = computed(() => (whole.value ? [whole.value] : passagesOf(props.file)).map(({ text, changed }) => clean(renderMarkdown(text, props.file.isNew ? undefined : changed))))
const isPartial = computed(() => !whole.value && !props.file.isNew)

/** Links to a heading stay on this page. */
function onClick(event: MouseEvent) {
  const href = (event.target as Element).closest('a')?.getAttribute('href')
  if (!href?.startsWith('#')) return
  event.preventDefault()
  let slug = href.slice(1)
  try { slug = decodeURIComponent(slug) } catch { /* Then it is meant as it is. */ }
  const headings = (event.currentTarget as HTMLElement).querySelectorAll('h1, h2, h3, h4, h5, h6')
  ;[...headings].find(heading => slugOf(heading.textContent ?? '') === slug)?.scrollIntoView({ block: 'start' })
}
</script>

<template>
  <div v-if="!loading" class="px-6 py-3 font-sans" @click="onClick">
    <p v-if="isPartial" class="pb-3 text-[13px] text-soft">{{ phrases.ui.passages }}</p>
    <article v-for="(passage, i) in passages" :key="i" class="page" :class="{ 'mt-5 border-t border-dashed border-line pt-5': i > 0 }" v-html="passage" />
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
.page :deep(li > :is(ul, ol)) { margin-block: 0.25em; }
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
.page :deep(:is(tr, span)[data-changed]) { background: rgb(79 138 98 / 0.14); }
.page :deep(span[data-changed]) { border-radius: 4px; box-decoration-break: clone; padding-inline: 3px; margin-inline: -3px; }
.page :deep(hr[data-changed]) { border-color: var(--color-sage); }
</style>
