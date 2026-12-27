export interface Tea {
  id: string
  name: string
  /** Seconden trekken. */
  steep: number
  /** Graden Celsius. */
  water: number
  /** De kleur in het kopje als hij klaar is. */
  color: string
}

export const TEAS: Tea[] = [
  { id: 'groen', name: 'Groene thee', steep: 120, water: 75, color: '#b9b45a' },
  { id: 'zwart', name: 'Zwarte thee', steep: 180, water: 95, color: '#a3491f' },
  { id: 'kamille', name: 'Kamille', steep: 300, water: 100, color: '#e2b13c' },
]
