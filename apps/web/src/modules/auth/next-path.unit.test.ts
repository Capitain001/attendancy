import { describe, expect, it } from 'vitest'
import { buildPathWithNext, resolveSafeNextPath } from './next-path'

describe('resolveSafeNextPath', () => {
  it.each(['/join/ABCD2345', '/session/attendance?token=a'])('garde %s', (next) => {
    expect(resolveSafeNextPath(next)).toBe(next)
  })

  it.each([
    null,
    '',
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/\t/evil.test',
    '/..//evil.test',
    '//[',
  ])('refuse %j', (next) => {
    expect(resolveSafeNextPath(next)).toBeNull()
  })
})

describe('buildPathWithNext', () => {
  it('ajoute la destination encodée, seulement si elle est sûre', () => {
    expect(buildPathWithNext('/login', '/join/A')).toBe('/login?next=%2Fjoin%2FA')
    expect(buildPathWithNext('/login', '//evil.test')).toBe('/login')
  })
})
