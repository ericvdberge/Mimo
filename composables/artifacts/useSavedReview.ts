import type { Progress, SavedWalk } from '#shared/review'

/** Keeps the review you are on at the server, so a reload does not lose how far you were. */
export function useSavedReview() {
  const workspace = useWorkspaceStore()
  const artifacts = useArtifactsStore()
  const walks = useWalkStore()

  /** The newest review of this project, unless you threw it away. */
  const current = computed(() => {
    const project = workspace.project?.id
    const walk = Object.values(walks.walks).findLast(walk => walk.project === project && !walk.isDemo)
    if (!project || !walk) return null
    const rest = artifacts.byId.get(`comments-${walk.id}`)
    if (!rest && !artifacts.byId.has(`story-${walk.id}`) && !artifacts.byId.has(`parts-${walk.id}`)) return { project, walk: walk.id, body: null }
    const { seen, fresh, shown, sent, ending } = walk
    const progress: Progress = { seen, fresh, shown, sent, ending, comments: rest?.type === 'review' ? rest.data.comments : [], session: walks.sessions[project] }
    return { project, walk: walk.id, body: JSON.stringify({ walk: walk.id, progress }) }
  })

  /** Saves every change, one after the other, so an older one never arrives last. */
  function keepSaving() {
    let saving: Promise<unknown> = Promise.resolve()
    watch(() => current.value && JSON.stringify(current.value), () => {
      const now = current.value
      if (!now) return
      const { project, walk, body } = now
      saving = saving
        .then(() => (body
          ? $fetch(`/api/reviews/${project}`, { method: 'PUT', body, headers: { 'content-type': 'application/json' } })
          : $fetch(`/api/reviews/${project}`, { method: 'DELETE', query: { walk } })))
        .catch(error => console.warn('The review could not be saved:', error))
    })
  }

  const load = (project: string) => $fetch<{ saved: SavedWalk | null }>(`/api/reviews/${project}`).then(({ saved }) => saved, () => null)

  return { keepSaving, load }
}
