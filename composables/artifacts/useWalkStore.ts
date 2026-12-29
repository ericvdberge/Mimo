import { defineStore } from 'pinia'
import type { PartRef } from '#shared/artifact'
import type { PartUpdate } from '#shared/companion'
import type { Ending, Progress, Walk } from '#shared/review'

/** A walk with how far you are. */
export interface OpenWalk extends Walk {
  /** The parts you have been through, by id. */
  seen: number[]
  /** What Mimo wrote in a part since you last ticked it off, as `path: code`. */
  fresh: Record<number, string[]>
  /** The overview comes by itself once, after the story. */
  shown: boolean
  /** Where to see it, once it is with the pull request. */
  sent?: string
  /** How you ended it. */
  ending?: Ending
  /** What Mimo is putting on the pull request right now. */
  finishing?: Ending
  /** Why that did not work. */
  problem?: string
}

/** The changes you are going through part by part, by id. What you do with them is in `useWalk`. */
export const useWalkStore = defineStore('walk', () => {
  const walks = ref<Record<string, OpenWalk>>({})
  /** The comment you want to see where it was placed. The panel that shows it goes there, and clears this. */
  const target = ref<string | null>(null)

  /** The conversation with Mimo in each project. */
  const sessions = ref<Record<string, string | undefined>>({})

  function start(walk: Walk, { seen = [], fresh = {}, shown = false, sent, ending }: Partial<Progress> = {}) {
    walks.value[walk.id] = { ...walk, seen, fresh, shown, sent, ending }
    return walks.value[walk.id]!
  }

  const partOf = (ref?: PartRef) => ref && walks.value[ref.walk]?.parts.find(({ id }) => id === ref.id)
  const isSeen = (ref: PartRef) => !!walks.value[ref.walk]?.seen.includes(ref.id)

  function setSeen({ walk, id }: PartRef, seen: boolean) {
    const mine = walks.value[walk]
    if (!mine) return
    mine.seen = mine.seen.filter(other => other !== id)
    if (!seen) return
    mine.seen.push(id)
    delete mine.fresh[id]
  }

  /** Something was fixed. Returns the parts you had been through that have new lines in them now. */
  function update(id: string, parts: PartUpdate[]) {
    const walk = walks.value[id]
    if (!walk) return []
    const again: number[] = []
    for (const now of parts) {
      const part = walk.parts.find(part => part.id === now.id)
      if (!part) continue
      const known = new Set(addedIn(part.patch))
      const fresh = addedIn(now.patch).filter(line => !known.has(line))
      Object.assign(part, now)
      if (!fresh.length) continue
      walk.fresh[part.id] = [...(walk.fresh[part.id] ?? []), ...fresh]
      if (!walk.seen.includes(part.id)) continue
      walk.seen = walk.seen.filter(seen => seen !== part.id)
      again.push(part.id)
    }
    return again
  }

  return { walks, target, sessions, start, partOf, isSeen, setSeen, update }
})

/** Every line that was added, with the file it is in. Empty ones and lone brackets say nothing. */
function addedIn(patch: string) {
  let path = ''
  return patch.split('\n').flatMap((line) => {
    if (line.startsWith('diff --git ')) path = line.split(' b/').at(-1)!
    return line.startsWith('+') && !line.startsWith('+++ ') && /\w/.test(line) ? [`${path}: ${line.slice(1).trim()}`] : []
  })
}
