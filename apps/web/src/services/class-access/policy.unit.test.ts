import { describe, expect, it } from 'vitest'
import { CLASS_ACCESS_ALPHABET, CLASS_ACCESS_LENGTH } from './constants'
import { isClassAccessOpen } from './policy'
import { computeClassAccessOpenUntil, generateClassAccess } from './utils'

const now = new Date('2026-01-01T12:00:00Z')

describe('class-access', () => {
  it("est fermé sans date ou à l'échéance, ouvert avant", () => {
    expect(isClassAccessOpen(null, now)).toBe(false)
    expect(isClassAccessOpen(now, now)).toBe(false)
    expect(isClassAccessOpen(new Date(now.getTime() + 1), now)).toBe(true)
  })

  it("ouvre l'accès pour 15 jours", () => {
    expect(computeClassAccessOpenUntil(now)).toEqual(new Date('2026-01-16T12:00:00Z'))
  })

  it("génère un code de la bonne longueur dans l'alphabet", () => {
    const code = generateClassAccess()
    expect(code).toHaveLength(CLASS_ACCESS_LENGTH)
    expect([...code].every((char) => CLASS_ACCESS_ALPHABET.includes(char))).toBe(true)
  })
})
