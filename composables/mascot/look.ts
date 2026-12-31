import type { ArtifactType } from '#shared/artifact'
import type { Color } from '#shared/desk'

export const DRAWERS = ['top', 'middle', 'bottom'] as const
export type DrawerName = (typeof DRAWERS)[number]

/** Where Mimo keeps things. What you hand back goes into the same drawer it came from. */
export const DRAWER_FOR: Record<ArtifactType, DrawerName> = {
  'screenshot': 'top',
  'video': 'top',
  'git-diff': 'middle',
  'test-results': 'middle',
  'review': 'middle',
  'live-preview': 'bottom',
  'activity': 'bottom',
  'story': 'top',
  'parts': 'bottom',
}

/** The paint of every Mimo, and the background of its face when it is small. */
export const COATS: Record<Color, { paint: string; front: string; face: string }> = {
  green: { paint: '#8ea596', front: '#9fb4a5', face: '#b9cfbf' },
  pink: { paint: '#c79189', front: '#d3a29a', face: '#eec2ba' },
  blue: { paint: '#7f9dbd', front: '#93aecb', face: '#b0c7df' },
  yellow: { paint: '#cfae62', front: '#dabd78', face: '#eed391' },
  purple: { paint: '#9a8cc6', front: '#ab9ed3', face: '#c9bdec' },
}

/**
 * Proportions and colours of Mimo, in one place so the character can be tuned
 * without touching the code that builds it.
 *
 * Mimo is an old chest of drawers from a workshop, on one wheel, with two odd
 * lenses for eyes. One unit is roughly half its height; the floor is y = 0.
 */
export const MASCOT_LOOK = {
  color: {
    ...COATS.green,
    chip: '#dcd9cf',
    metal: '#c9c5bf',
    brass: '#c7a062',
    rubber: '#35323a',
    inside: '#3b4640',
    lens: '#15131c',
    iris: '#bfaef0',
    lavender: '#b9a8e6',
    lavenderSoft: '#d9cff3',
    paper: '#fffdf9',
    pencil: '#e2b04a',
    shadow: '#6b5a78',
  },
  wheel: { radius: 0.3, half: 0.135, treads: 22 },
  cabinet: { center: 1.02, size: [0.84, 0.74, 0.56] as const },
  drawer: {
    y: { top: 1.235, middle: 1.015, bottom: 0.805 } satisfies Record<DrawerName, number>,
    height: { top: 0.2, middle: 0.19, bottom: 0.19 } satisfies Record<DrawerName, number>,
    width: 0.71,
    /** Where the fronts are when shut, and how far they slide. */
    front: 0.28,
    travel: 0.3,
    /** The middle of the handle, seen from the middle of the front. */
    handle: [0, -0.045, 0.085] as const,
  },
  neck: { base: [0, 1.43, -0.06] as const, radius: 0.041, ridges: 24 },
  head: {
    rest: [0.03, 1.86, 0.07] as const,
    /** Where the neck enters, in head space. */
    socket: [0.045, -0.1, -0.07] as const,
  },
  /** A large lens and a small one. `side` is 1 on the side where panels are held out. */
  eyes: [
    { side: -1, at: [-0.155, 0.02], radius: 0.235, depth: 0.24, visor: 0.16 },
    { side: 1, at: [0.215, -0.035], radius: 0.15, depth: 0.2, visor: -0.2 },
  ] as const,
  arm: { shoulder: [0.455, 1.14, 0.02] as const, upper: 0.36, fore: 0.31 },
  /** From the wrist to the middle of the grip. */
  hand: { reach: 0.165 },
}
