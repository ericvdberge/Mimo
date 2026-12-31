import { defineStore } from 'pinia'
import type { DiffSpot, GitDiffArtifact, PartRef, ReviewArtifact, ReviewComment } from '#shared/artifact'
import type { CompanionEvent, PartUpdate } from '#shared/companion'
import { followSpot, parseUnifiedDiff, setTask } from '#shared/diff'

/**
 * The comments you leave on Mimo's work, and the queue they form. The comments
 * themselves live in the review panels; this only looks after what happens to them.
 */
export const useReviewStore = defineStore('review', () => {
  const workspace = useWorkspaceStore()
  const artifacts = useArtifactsStore()
  const walks = useWalkStore()
  const phrases = usePhrases()

  /** True after Stop, or when something went wrong. Mimo then waits until you say to go on. */
  const held = ref<Record<string, boolean>>({})
  const here = () => workspace.project?.id
  const isPaused = (project?: string) => !!held.value[project ?? '']
  const paused = computed({ get: () => isPaused(here()), set: (hold) => { held.value[here() ?? ''] = hold } })
  let turns = 0

  const every = computed(() => artifacts.items.filter((item): item is ReviewArtifact => item.type === 'review'))
  const reviewsOf = (project?: string) => every.value.filter(item => !item.project || item.project === project)
  const reviews = computed(() => reviewsOf(here()))
  /** What Mimo still has to do in a project, in the order you asked for it. */
  const queueOf = (project?: string) => reviewsOf(project)
    .flatMap(review => review.data.comments)
    .filter(comment => comment.status === 'queued' || comment.status === 'working')
    .sort((a, b) => a.turn! - b.turn!)
  const queue = computed(() => queueOf(here()))
  const nextOf = (project?: string) => (isPaused(project) ? undefined : queueOf(project).find(comment => comment.status === 'queued'))

  /** The panel that collects your comments on changes like these: one per project, one for the samples, and one for every walk. */
  const reviewId = (diff: GitDiffArtifact) => `comments-${diff.data.part?.walk ?? diff.project ?? 'samples'}`
  const reviewOf = (diff: GitDiffArtifact) => reviews.value.find(review => review.id === reviewId(diff))
  /** The comments on exactly these changes. In a walk the same line can be on show in two parts. */
  const commentsOn = (diff: GitDiffArtifact) => reviewOf(diff)?.data.comments.filter(comment => comment.part?.id === diff.data.part?.id) ?? []
  const homeOf = (comment: ReviewComment) => every.value.find(review => review.data.comments.includes(comment))

  const find = (id: string) => every.value.flatMap(review => review.data.comments).find(comment => comment.id === id)

  function enqueue(comment: ReviewComment) {
    // Stopping was about what was in line back then.
    if (!queue.value.length) paused.value = false
    comment.before = comment.status
    comment.status = 'queued'
    comment.turn = ++turns
  }

  /** Leaves a comment on a line. Mimo picks it up as soon as it has a moment, unless you only want to keep it. */
  function place(diff: GitDiffArtifact, spot: DiffSpot, text: string, keep = false) {
    const { part } = diff.data
    if (!reviewOf(diff)) {
      artifacts.add({
        id: reviewId(diff),
        type: 'review',
        title: part ? phrases.value.ui.whatIsLeft : phrases.value.ui.yourRemarks,
        detail: diff.data.branch,
        isDemo: diff.isDemo,
        project: diff.project,
        data: { comments: [], walk: part?.walk },
      })
    }
    const { comments } = reviewOf(diff)!.data
    comments.push({ ...spot, id: crypto.randomUUID(), status: 'open', messages: [{ by: 'you', text }], diff: diff.id, part })
    if (!keep) enqueue(comments.at(-1)!)
  }

  /** Says something back. That puts the comment in the queue again. */
  function reply(comment: ReviewComment, text: string) {
    comment.messages.push({ by: 'you', text })
    enqueue(comment)
  }

  /** Takes back the last thing you said, as long as Mimo has not started on it. */
  function takeBack(comment: ReviewComment) {
    if (comment.status !== 'queued') return
    const review = homeOf(comment)
    comment.messages.pop()
    if (comment.messages.length) comment.status = comment.before ?? 'open'
    else if (review) {
      remove(comment)
      if (!review.data.comments.length && !review.data.walk && !artifacts.panel(review.id)) artifacts.forget(review.id)
    }
  }

  /** Takes a comment off the list, such as a note of Mimo you do not agree with. */
  function remove(comment: ReviewComment) {
    const review = homeOf(comment)
    if (review) review.data.comments = review.data.comments.filter(({ id }) => id !== comment.id)
  }

  /** Whatever Mimo was busy with goes back in line. */
  function letGo(project = here()) {
    for (const comment of queueOf(project)) comment.status = 'queued'
  }

  /** After a reload. What was in line waits until you say to go on, because every comment is billed. */
  function restore(comments: ReviewComment[]) {
    for (const comment of comments) if (comment.status === 'working') comment.status = 'queued'
    turns = Math.max(turns, ...comments.map(comment => comment.turn ?? 0))
    if (comments.some(comment => comment.status === 'queued')) paused.value = true
  }

  function pause(project = here()) {
    letGo(project)
    held.value[project ?? ''] = queueOf(project).length > 0
  }

  function answer({ id, text, fixed, changes, parts }: Omit<Extract<CompanionEvent, { type: 'comment' }>, 'type'>) {
    // You may have thrown it away in the meantime.
    const comment = find(id)
    if (!comment) return
    // Mimo may put it differently on second thoughts.
    const last = comment.messages.at(-1)
    if (last?.by === 'mimo') last.text = text
    else comment.messages.push({ by: 'mimo', text })
    comment.status = fixed ? 'fixed' : 'open'

    if (parts && comment.part) updateWalk(comment.part, parts)
    if (changes && comment.diff) updateDiff(comment.diff, changes)
  }

  function updateDiff(id: string, changes: { branch: string; patch: string }) {
    const diff = artifacts.byId.get(id)
    if (diff?.type !== 'git-diff') return
    // A new object, because samples share theirs.
    diff.data = { ...diff.data, ...changes }
    follow(diff)
  }

  /** Ticks a task in a markdown file, or takes the tick away. In a sample there is no file, only the diff. */
  async function tick(diff: GitDiffArtifact, path: string, line: number, done: boolean) {
    const { patch, branch, part } = diff.data
    const files = parseUnifiedDiff(patch)
    if (!diff.project) {
      const text = files.find(file => file.path === path)?.hunks.flatMap(hunk => hunk.lines).find(({ newNumber }) => newNumber === line)?.text ?? ''
      return updateDiff(diff.id, { branch, patch: patch.replace(`\n+${text}\n`, () => `\n+${setTask(text, done) ?? text}\n`) })
    }
    const { changes, parts } = await $fetch(`/api/projects/${diff.project}/task`, { method: 'POST', body: { path, line, done, part, files: files.map(({ path }) => path) } })
    if (parts && part) updateWalk(part, parts)
    if (changes) updateDiff(diff.id, changes)
  }

  /** The code has moved, so the comments on it move along. */
  function follow(diff: GitDiffArtifact) {
    const files = parseUnifiedDiff(diff.data.patch)
    for (const comment of commentsOn(diff)) {
      if (comment.diff === diff.id) followSpot(files, comment)
    }
  }

  /** A fix for one part can change others too, so every panel and comment that shows them follows. */
  function updateWalk({ walk }: PartRef, parts: PartUpdate[]) {
    const again = walks.update(walk, parts)
    const comments = reviews.value.find(review => review.data.walk === walk)?.data.comments ?? []
    for (const { id, patch } of parts) {
      const files = parseUnifiedDiff(patch)
      for (const comment of comments) if (comment.part?.id === id) followSpot(files, comment)
      const diff = artifacts.byId.get(`${walk}-${id}`)
      if (diff?.type === 'git-diff') diff.data.patch = patch
    }
    if (again.length) workspace.say(phrases.value.lookAgain(again), 'reply', workspace.deskIn(walks.walks[walk]?.project))
  }

  return { paused, queue, queueOf, nextOf, reviewOf, commentsOn, homeOf, find, place, reply, takeBack, remove, letGo, pause, restore, answer, tick }
})
