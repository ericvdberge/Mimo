import type { Artifact, GitDiffArtifact, PartRef, ReviewArtifact, ReviewComment } from '#shared/artifact'
import type { Ending, OutgoingComment, SavedWalk, Walk } from '#shared/review'

/** Going through changes together: the story, the overview, part by part, and what is left at the end. */
export function useWalk() {
  const store = useWalkStore()
  const artifacts = useArtifactsStore()
  const review = useReviewStore()
  const workspace = useWorkspaceStore()
  const phrases = usePhrases()
  const { present, putAway } = usePresentation()
  const { setState } = useMascot()

  /** Mimo is not in the middle of something else, so a line of its own fits here. */
  function say(text: string) {
    if (!workspace.busy && !workspace.speaking) workspace.say(text)
  }

  /** Everything of a walk carries the same labels. */
  const labels = ({ name, isDemo, project }: Walk) => ({ detail: name, isDemo, project })

  /** Starts with the story. Mimo's own notes are waiting at their lines, and at the end. */
  function begin(walk: Walk) {
    // After a reload it can come by twice: from what was saved, and from Mimo itself.
    if (store.walks[walk.id]) return
    store.start(walk)
    putInDrawers(walk, notesOf(walk))
    return present(storyOf(walk))
  }

  /** Puts a review back the way it was before the page was reloaded. */
  function goBackTo({ walk, progress }: SavedWalk) {
    if (store.walks[walk.id]) return
    if (!progress) return begin(walk)
    store.start(walk, progress)
    review.restore(progress.comments)
    putInDrawers(walk, progress.comments)
    artifacts.add(storyOf(walk))
    if (!progress.shown) return present(storyOf(walk))
    const isThrough = progress.seen.length === walk.parts.length
    if (isThrough) artifacts.add(partsOf(walk))
    // With nothing left to do, to send or to decide, it can stay in its drawer.
    if (isThrough && (progress.sent || (!walk.pull?.canSend && progress.comments.every(({ status }) => status === 'fixed')))) return
    say(phrases.value.whereWeWere)
    return isThrough ? showRest(walk.id) : showParts(walk.id)
  }

  const notesOf = (walk: Walk) => walk.notes.map(({ part, title, text, ...spot }): ReviewComment => ({
    ...spot,
    id: crypto.randomUUID(),
    title,
    status: 'open',
    messages: [{ by: 'mimo', text }],
    part: { walk: walk.id, id: part },
  }))
  const putInDrawers = (walk: Walk, comments: ReviewComment[]) =>
    artifacts.add({ id: `comments-${walk.id}`, type: 'review', title: phrases.value.ui.whatIsLeft, ...labels(walk), data: { comments, walk: walk.id } })
  const storyOf = (walk: Walk): Artifact => ({ id: `story-${walk.id}`, type: 'story', title: phrases.value.ui.story, ...labels(walk), data: { walk: walk.id, before: walk.before, after: walk.after } })
  const partsOf = (walk: Walk): Artifact => ({ id: `parts-${walk.id}`, type: 'parts', title: phrases.value.ui.parts, ...labels(walk), data: { walk: walk.id } })

  function showParts(id: string) {
    const walk = store.walks[id]
    if (!walk) return
    const overview = `parts-${id}`
    if (!walk.shown) say(phrases.value.partsOf(walk.files, walk.parts.length))
    walk.shown = true
    // It is on stage already, so it only has to come back to Mimo's side.
    if (artifacts.panel(overview)) artifacts.raise(overview)
    else return present(partsOf(walk))
  }

  /** The story is over. If you went on to something else in the meantime, the overview waits until you ask. */
  function storyDone(id: string) {
    if (!store.walks[id]?.shown && !workspace.busy && !workspace.hearing) void showParts(id)
  }

  /** Opens a part, at one of the comments in it if you came for that. */
  function openPart(ref: PartRef, comment?: string) {
    store.target = comment ?? null
    const walk = store.walks[ref.walk]
    const part = store.partOf(ref)
    if (!walk || !part) return
    const open = artifacts.items.find((item): item is ReviewArtifact => item.id === `comments-${ref.walk}`)
      ?.data.comments.filter(comment => comment.part?.id === ref.id && comment.status === 'open' && comment.title).length ?? 0
    say([part.goal, open && phrases.value.notesHere(open)].filter(Boolean).join(' '))
    const { patch, title, id } = part
    return present({ id: `${walk.id}-${id}`, type: 'git-diff', title: `${id}. ${title}`, ...labels(walk), data: { branch: walk.name, message: title, patch, part: ref } })
  }

  /** Ticks off a part and goes back to the overview, or on to what is left after the last one. */
  function finishPart(diff: GitDiffArtifact) {
    const ref = diff.data.part
    const walk = ref && store.walks[ref.walk]
    if (!walk) return
    if (store.isSeen(ref)) return store.setSeen(ref, false)
    store.setSeen(ref, true)
    const left = walk.parts.length - walk.seen.length
    say(left ? phrases.value.partDone(left) : phrases.value.allSeen)
    if (!left) return showRest(walk.id)
    const overview = `parts-${walk.id}`
    if (!artifacts.panel(overview)) return showParts(walk.id)
    // It takes the place of what you were reading.
    if (artifacts.panel(overview)!.dock === 'left') artifacts.setDock(overview, 'right')
    return putAway(diff.id)
  }

  /** What is still open, and a way to send it. */
  function showRest(id: string) {
    const walk = store.walks[id]
    if (!walk) return
    const rest = artifacts.byId.get(`comments-${id}`)
    return present(rest ?? { id: `comments-${id}`, type: 'review', title: phrases.value.ui.whatIsLeft, ...labels(walk), data: { comments: [], walk: id } })
  }

  /** What the author gets to see: the remark itself, without what you and Mimo said about it afterwards. */
  const toSend = ({ file, line, removed, code, above, title, messages }: ReviewComment): OutgoingComment =>
    ({ file, line, removed, code, above, text: [title && `**${title}**`, messages[0]!.text].filter(Boolean).join('\n\n') })

  /** Ends the review at the pull request, comments included. Throws with what was said there if it did not work. */
  async function send(id: string, ending: Ending, comments: ReviewComment[]) {
    const walk = store.walks[id]
    if (!walk) return
    if (walk.isDemo) {
      say(phrases.value.sampleSend)
      return
    }
    const response = await fetch(`/api/walks/${id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ending, comments: comments.map(toSend), note: phrases.value.waitNote }),
    })
    const answer = await response.json().catch(() => ({})) as { url?: string; message?: string; data?: { placed: number; moved: boolean } }
    // Some may have arrived before it went wrong. Those should not go twice.
    for (const comment of comments.slice(0, response.ok ? undefined : answer.data?.placed ?? 0)) comment.sent = true
    if (answer.data?.moved) throw new Error(phrases.value.movedOn)
    if (!response.ok || !answer.url) throw new Error(phrases.value.notSent(walk.pull!.host, answer.message || response.statusText))
    walk.sent = answer.url
    walk.ending = ending
    say(phrases.value.ended[ending])
    if (!workspace.busy) setState('SUCCESS')
  }

  return { begin, goBackTo, showParts, storyDone, openPart, finishPart, showRest, send }
}
