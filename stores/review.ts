import { defineStore } from 'pinia'
import type { DiffSpot, GitDiffArtifact, ReviewArtifact, ReviewComment } from '~/types/artifact'
import type { CompanionEvent } from '~/services/companion/types'

/**
 * The comments you leave on Mimo's work, and the queue they form. The comments
 * themselves live in the review panels; this only looks after what happens to them.
 */
export const useReviewStore = defineStore('review', () => {
  const workspace = useWorkspaceStore()
  const artifacts = useArtifactsStore()
  const phrases = usePhrases()

  /** True after Stop, or when something went wrong. Mimo then waits until you say to go on. */
  const paused = ref(false)
  let turns = 0

  const reviews = computed(() => artifacts.items.filter((item): item is ReviewArtifact =>
    item.type === 'review' && (!item.project || item.project === workspace.project?.id)))
  /** What Mimo still has to do, in the order you asked for it. */
  const queue = computed(() => reviews.value
    .flatMap(review => review.data.comments)
    .filter(comment => comment.status === 'queued' || comment.status === 'working')
    .sort((a, b) => a.turn! - b.turn!))
  const next = computed(() => queue.value.find(comment => comment.status === 'queued'))

  /** The panel that collects your comments on changes like these: one per project, and one for the samples. */
  const reviewId = (diff: GitDiffArtifact) => `comments-${diff.project ?? 'samples'}`
  const reviewOf = (diff: GitDiffArtifact) => reviews.value.find(review => review.id === reviewId(diff))
  const homeOf = (comment: ReviewComment) => reviews.value.find(review => review.data.comments.includes(comment))

  function enqueue(comment: ReviewComment) {
    // Stopping was about what was in line back then.
    if (!queue.value.length) paused.value = false
    comment.before = comment.status
    comment.status = 'queued'
    comment.turn = ++turns
  }

  /** Leaves a comment on a line. Mimo picks it up as soon as it has a moment. */
  function place(diff: GitDiffArtifact, spot: DiffSpot, text: string) {
    if (!reviewOf(diff)) {
      artifacts.add({
        id: reviewId(diff),
        type: 'review',
        title: phrases.value.ui.yourRemarks,
        detail: diff.data.branch,
        isDemo: diff.isDemo,
        project: diff.project,
        data: { comments: [] },
      })
    }
    const { comments } = reviewOf(diff)!.data
    comments.push({ ...spot, id: crypto.randomUUID(), status: 'open', messages: [{ by: 'you', text }], diff: diff.id })
    enqueue(comments.at(-1)!)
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
      review.data.comments = review.data.comments.filter(({ id }) => id !== comment.id)
      if (!review.data.comments.length && !artifacts.panel(review.id)) artifacts.forget(review.id)
    }
  }

  /** Whatever Mimo was busy with goes back in line. */
  function letGo() {
    for (const comment of queue.value) comment.status = 'queued'
  }

  function pause() {
    letGo()
    paused.value = queue.value.length > 0
  }

  function answer({ id, text, fixed, changes }: Omit<Extract<CompanionEvent, { type: 'comment' }>, 'type'>) {
    // You may have thrown it away in the meantime.
    const comment = reviews.value.flatMap(review => review.data.comments).find(comment => comment.id === id)
    if (!comment) return
    // Mimo may put it differently on second thoughts.
    const last = comment.messages.at(-1)
    if (last?.by === 'mimo') last.text = text
    else comment.messages.push({ by: 'mimo', text })
    comment.status = fixed ? 'fixed' : 'open'

    const diff = comment.diff && artifacts.byId.get(comment.diff)
    if (changes && diff && diff.type === 'git-diff') {
      Object.assign(diff.data, changes)
      follow(diff)
    }
  }

  /** The code has moved, so the comments on it move along. */
  function follow(diff: GitDiffArtifact) {
    const files = parseUnifiedDiff(diff.data.patch)
    for (const comment of reviewOf(diff)?.data.comments ?? []) {
      const file = comment.diff === diff.id && files.find(({ path }) => path === comment.file)
      const found = file && findSpot(file, comment)
      if (found && !found.moved) comment.line = found.number
    }
  }

  return { paused, queue, next, reviewOf, homeOf, place, reply, takeBack, letGo, pause, answer }
})
