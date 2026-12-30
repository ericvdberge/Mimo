import { defineStore } from 'pinia'
import type { Artifact, OpenPanel, PanelDock } from '#shared/artifact'

/**
 * Artifacts and which of them are on stage. Anything not on stage is in the
 * mascot's drawers and can be taken out again. Positions are not stored here:
 * they change every frame and belong to the Stage.
 */
export const useArtifactsStore = defineStore('artifacts', () => {
  const workspace = useWorkspaceStore()
  const items = ref<Artifact[]>([])
  const panels = ref<OpenPanel[]>([])
  /** The panel in the mascot's hands. */
  const heldId = ref<string | null>(null)
  const topOrder = ref(1)

  const byId = computed(() => new Map(items.value.map(item => [item.id, item])))
  /** Which Mimo a sample is from. Samples belong to no project. */
  const makers = ref<Record<string, string>>({})
  /** Every Mimo has its own drawers. */
  const isHere = (item: Artifact) => (item.project ? item.project === workspace.project?.id : (makers.value[item.id] ?? workspace.deskId) === workspace.deskId)
  const stowed = computed(() => items.value.filter(item =>
    !panels.value.some(p => p.id === item.id) && isHere(item)))

  const panel = (id: string) => panels.value.find(p => p.id === id)

  function add(artifact: Artifact) {
    const at = items.value.findIndex(item => item.id === artifact.id)
    if (at === -1) items.value.push(artifact)
    else items.value[at] = artifact
  }

  /** Nobody is working on a step in this project any more, however that ended. */
  function restSteps(project?: string) {
    for (const item of items.value) {
      if (item.project !== project || item.type !== 'test-results' || !item.data.plan) continue
      for (const step of item.data.suites.flatMap(suite => suite.cases)) if (step.status === 'running') step.status = 'waiting'
    }
  }

  function open(id: string): OpenPanel {
    const existing = panel(id)
    if (existing) return existing
    const next: OpenPanel = { id, dock: 'right', expanded: false, order: ++topOrder.value, phase: 'entering' }
    panels.value.push(next)
    return panel(id)!
  }

  function close(id: string) {
    panels.value = panels.value.filter(p => p.id !== id)
    if (heldId.value === id) heldId.value = null
  }

  function forget(id: string) {
    close(id)
    items.value = items.value.filter(item => item.id !== id)
  }

  /** Throws away everything that belongs to a project. */
  function forgetProject(project: string) {
    items.value = items.value.filter(item => item.project !== project)
  }

  function setDock(id: string, dock: PanelDock) {
    const target = panel(id)
    if (target) target.dock = dock
  }

  function setExpanded(id: string, expanded: boolean) {
    for (const p of panels.value) p.expanded = p.id === id && expanded
  }

  function raise(id: string) {
    const target = panel(id)
    if (target && target.order !== topOrder.value) target.order = ++topOrder.value
  }

  return { items, panels, heldId, byId, stowed, makers, isHere, panel, add, restSteps, open, close, forget, forgetProject, setDock, setExpanded, raise }
})
