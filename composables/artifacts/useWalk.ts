import type { GitDiffArtifact, PartRef, ReviewArtifact, ReviewComment } from '#shared/artifact'
import type { OutgoingComment, Walk } from '#shared/review'

/** Going through changes together: the story, the overview, part by part, and what is left at the end. */
export function useWalk() {
  const store = useWalkStore()
  const artifacts = useArtifactsStore()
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
    store.start(walk)
    const comments = walk.notes.map(({ part, title, text, ...spot }): ReviewComment => ({
      ...spot,
      id: crypto.randomUUID(),
      title,
      status: 'open',
      messages: [{ by: 'mimo', text }],
      part: { walk: walk.id, id: part },
    }))
    artifacts.add({ id: `comments-${walk.id}`, type: 'review', title: phrases.value.ui.whatIsLeft, ...labels(walk), data: { comments, walk: walk.id } })
    return present({ id: `story-${walk.id}`, type: 'story', title: phrases.value.ui.story, ...labels(walk), data: { walk: walk.id, before: walk.before, after: walk.after } })
  }

  function showParts(id: string) {
    const walk = store.walks[id]
    if (!walk) return
    const overview = `parts-${id}`
    if (!walk.shown) say(phrases.value.partsOf(walk.files, walk.parts.length))
    walk.shown = true
    // It is on stage already, so it only has to come back to Mimo's side.
    if (artifacts.panel(overview)) artifacts.raise(overview)
    else return present({ id: overview, type: 'parts', title: phrases.value.ui.parts, ...labels(walk), data: { walk: id } })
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

  /** What would be on GitHub: the remark itself, without what you and Mimo said about it afterwards. */
  const toSend = ({ file, line, removed, code, above, title, messages }: ReviewComment): OutgoingComment =>
    ({ file, line, removed, code, above, text: [title && `**${title}**`, messages[0]!.text].filter(Boolean).join('\n\n') })

  /** Puts comments on GitHub as a draft. Throws with what GitHub said if it did not work. */
  async function send(id: string, comments: ReviewComment[]) {
    const walk = store.walks[id]
    if (!walk) return
    if (walk.isDemo) {
      say(phrases.value.sampleSend)
      return
    }
    const response = await fetch(`/api/walks/${id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ comments: comments.map(toSend) }),
    })
    const answer = await response.json().catch(() => ({})) as { url?: string; message?: string }
    if (!response.ok || !answer.url) throw new Error(answer.message || response.statusText)
    walk.sent = answer.url
    for (const comment of comments) comment.sent = true
    say(phrases.value.sent)
    if (!workspace.busy) setState('SUCCESS')
  }

  return { begin, showParts, storyDone, openPart, finishPart, showRest, send }
}
