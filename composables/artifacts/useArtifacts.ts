import { createDemoArtifact, type SampleType } from './demo'

/** Actions the interface offers on artifacts. */
export function useArtifacts() {
  const store = useArtifactsStore()
  const { present, putAway, takeOut, toggleExpanded, pickUp } = usePresentation()

  return {
    panels: computed(() => store.panels),
    stowed: computed(() => store.stowed),
    get: (id: string) => store.byId.get(id),
    raise: store.raise,
    forget: store.forget,
    present,
    presentDemo: (type: SampleType) => present(createDemoArtifact(type)),
    putAway,
    takeOut,
    toggleExpanded,
    pickUp,
  }
}
