import type { FolderListing, ProjectInfo } from '~/services/companion/types'

const PROBLEMS = { 403: 'closed', 404: 'missing', 409: 'wide', 422: 'broken' } as const

/** The projects Mimo knows, and looking around on this machine for another one. */
export function useProjects() {
  const workspace = useWorkspaceStore()
  const artifacts = useArtifactsStore()
  const phrases = usePhrases()
  const { switchProject } = useCompanion()

  const listing = ref<FolderListing | null>(null)
  const problem = ref('')
  let latest = 0

  function explain(error: unknown) {
    const status = (error as { statusCode?: number }).statusCode as keyof typeof PROBLEMS
    problem.value = phrases.value.ui.folderProblem[PROBLEMS[status] ?? 'other']
  }

  /** Shows what is in a folder. Starts in the home folder. */
  async function look(path?: string) {
    const mine = ++latest
    try {
      const found = await $fetch<FolderListing>('/api/projects/folders', { query: { path } })
      if (mine !== latest) return
      listing.value = found
      problem.value = ''
    } catch (error) {
      if (mine === latest) explain(error)
    }
  }

  /** Puts a folder on the list and goes to work there. Returns false when it cannot be used. */
  async function open(path: string) {
    try {
      const project = await $fetch<ProjectInfo>('/api/projects', { method: 'POST', body: { path } })
      if (!workspace.projects.some(({ id }) => id === project.id)) workspace.projects.push(project)
      switchProject(project)
      return true
    } catch (error) {
      explain(error)
      return false
    }
  }

  async function forget({ id }: ProjectInfo) {
    await $fetch(`/api/projects/${id}`, { method: 'DELETE' })
    workspace.projects = workspace.projects.filter(project => project.id !== id)
    artifacts.forgetProject(id)
  }

  return { listing, problem, look, open, forget, switchProject }
}
