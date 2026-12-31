import { describe, expect, it } from 'vitest'
import { CLASS_CODE_ALPHABET, CLASS_CODE_LENGTH } from './constants'
import { isClassCodeOpen } from './policy'
import { computeClassCodeOpenUntil, generateClassCode } from './utils'

const now = new Date('2026-01-01T12:00:00Z')

describe('class-code', () => {
  it("est fermé sans date ou à l'échéance, ouvert avant", () => {
    expect(isClassCodeOpen(null, now)).toBe(false)
    expect(isClassCodeOpen(now, now)).toBe(false)
    expect(isClassCodeOpen(new Date(now.getTime() + 1), now)).toBe(true)
  })

  it("ouvre l'accès pour 15 jours", () => {
    expect(computeClassCodeOpenUntil(now)).toEqual(new Date('2026-01-16T12:00:00Z'))
  })

  it("génère un code de la bonne longueur dans l'alphabet", () => {
    const code = generateClassCode()
    expect(code).toHaveLength(CLASS_CODE_LENGTH)
    expect([...code].every((char) => CLASS_CODE_ALPHABET.includes(char))).toBe(true)
  })
})
