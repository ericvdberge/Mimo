import { createDemoArtifact } from '~/data/demo-artifacts'
import type { ArtifactType } from '~/types/artifact'

/** Actions the interface offers on artifacts. */
export function useArtifacts() {
  const store = useArtifactsStore()
  const { present, putAway, takeOut, toggleExpanded, pickUp } = usePresentation()

  return {
    panels: computed(() => store.panels),
    pocketed: computed(() => store.pocketed),
    get: (id: string) => store.byId.get(id),
    raise: store.raise,
    forget: store.forget,
    present,
    presentDemo: (type: ArtifactType) => present(createDemoArtifact(type)),
    putAway,
    takeOut,
    toggleExpanded,
    pickUp,
  }
}
