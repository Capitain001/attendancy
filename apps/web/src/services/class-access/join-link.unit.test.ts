import { describe, expect, it } from 'vitest'
import { buildClassJoinUrl } from './join-link'

describe('buildClassJoinUrl', () => {
  it.each(['https://app.test', 'https://app.test/'])('construit le lien depuis %s', (siteUrl) => {
    expect(buildClassJoinUrl(siteUrl, 'ABCD2345')).toBe('https://app.test/join/ABCD2345')
  })
})
