import { describe, expect, it } from 'vitest'
import { TEAS } from '../src/teas'
import { createTimer, elapsed, formatTime, pause, start, strength } from '../src/timer'

describe('de klok', () => {
  it('schrijft hele minuten met twee nullen', () => {
    expect(formatTime(180)).toBe('3:00')
  })

  it('zet een nul voor losse seconden', () => {
    expect(formatTime(125)).toBe('2:05')
  })

  it('gaat nooit onder nul', () => {
    expect(formatTime(-4)).toMatch(/^0:0/)
  })
})

describe('de timer', () => {
  it('begint op nul', () => {
    expect(elapsed(createTimer(), 9000)).toBe(0)
  })

  it('telt door na start', () => {
    expect(elapsed(start(createTimer(), 1000), 4000)).toBe(3)
  })

  it('onthoudt de tijd bij pauze', () => {
    const paused = pause(start(createTimer(), 1000), 4000)
    expect(elapsed(paused, 60_000)).toBe(3)
  })
})

describe('de thee', () => {
  it('is nooit sterker dan klaar', () => {
    expect(strength(500, 120)).toBe(1)
  })

  it('heeft voor elke soort een tijd en een kleur', () => {
    for (const tea of TEAS) {
      expect(tea.steep).toBeGreaterThan(0)
      expect(tea.color).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})
