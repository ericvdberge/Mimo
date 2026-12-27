import { Stage } from '~/lib/stage/Stage'

let stage: Stage | null = null

/**
 * The one stage shared by the canvas and the panels. Client only: the server
 * gets a throwaway instance, so nothing can leak between requests.
 */
export function useStage(): Stage {
  if (import.meta.server) return new Stage()
  return (stage ??= new Stage())
}
