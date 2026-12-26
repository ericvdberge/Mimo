/**
 * Proportions and colours of the mascot, in one place so the character can be
 * matched to reference art without touching the geometry code.
 * One unit is roughly half the character's height; feet rest at y = 0.
 */
export const MASCOT_LOOK = {
  color: {
    hood: '#fffdfa',
    face: '#fcf3e8',
    body: '#f7ead8',
    pocket: '#fffaf3',
    lining: '#b3a3dc',
    eye: '#2b2530',
    lavender: '#b9a8e6',
    lavenderSoft: '#d9cff3',
    shadow: '#6b5a78',
  },
  head: {
    /** Half-extents of the hood. */
    radius: [0.65, 0.555, 0.57] as const,
    /** 2 is an ellipsoid; higher reads softer-square. */
    squareness: 2.35,
    /** Widens the lower half so the hood sits heavy and friendly. */
    cheek: 0.07,
    /** Half-extents of the face opening. */
    opening: [0.475, 0.355] as const,
    openingSquareness: 2.5,
    lip: 0.05,
    faceInset: 0.075,
    /** Face axis points slightly down, like a hood pulled forward. */
    pitch: 0.09,
    pivotY: 0.9,
    centerY: 0.485,
  },
  eyes: { spread: 0.33, drop: -0.05, size: [0.059, 0.092, 0.031] as const },
  body: {
    /** [radius, height] pairs from the seat to the neck. */
    profile: [
      [0, 0.232], [0.14, 0.236], [0.235, 0.283], [0.296, 0.385], [0.306, 0.51],
      [0.279, 0.66], [0.232, 0.8], [0.18, 0.92], [0, 0.97],
    ] as const,
    depth: 0.9,
  },
  pocket: { centerY: 0.468, half: [0.178, 0.106] as const, thickness: 0.036, bulge: 0.155 },
  arm: { shoulder: [0.158, 0.765, 0.0] as const, upper: 0.26, fore: 0.25, radius: [0.086, 0.066] as const },
  hand: { size: [0.08, 0.096, 0.07] as const },
  leg: { hip: [0.122, 0.34, 0.0] as const, foot: [0.14, 0.098, 0.03] as const, radius: [0.112, 0.092] as const },
}
