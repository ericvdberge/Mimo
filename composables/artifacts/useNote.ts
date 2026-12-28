/** The comment being written, as far as your voice and hands are concerned. */
export interface OpenNote {
  /** Takes in what you are saying: the sentence so far, and `final` once it is over. */
  hear: (text: string, final: boolean) => void
  /** True once there is something to place. */
  ready: () => boolean
  place: () => void
}

const open = shallowRef<OpenNote | null>(null)

/** Set by the field you are writing in, and empty when there is none. */
export const useNote = () => open
