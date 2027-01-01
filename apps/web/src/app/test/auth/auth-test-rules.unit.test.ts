// src/app/test/auth/auth-test-rules.unit.test.ts
import { describe, expect, it } from 'vitest'
import {
  buildSimulatedEmailLinkPath,
  canSendTestInvitation,
  isAuthTestEmail,
  resolveInboxLinkHref,
} from './auth-test-rules'

describe('règles du banc de test auth', () => {
  it("n'accepte que les comptes de test", () => {
    expect(isAuthTestEmail('a@attendancy.test')).toBe(true)
    expect(isAuthTestEmail('a@gmail.com')).toBe(false)
    expect(isAuthTestEmail(undefined)).toBe(false)
  })

  it('rend cliquables les liens internes et Supabase seulement', () => {
    const internal = buildSimulatedEmailLinkPath('signup', 'abc')
    expect(resolveInboxLinkHref(internal, undefined)).toBe(internal)
    expect(resolveInboxLinkHref('https://x.supabase.co/v', 'https://x.supabase.co')).not.toBeNull()
    expect(resolveInboxLinkHref('https://evil.example/v', 'https://x.supabase.co')).toBeNull()
    expect(resolveInboxLinkHref('undefined/v', undefined)).toBeNull()
  })

  it('réserve l’invitation à une direction ou un enseignant avec organisation', () => {
    expect(canSendTestInvitation({ role: 'DIRECTION', organization: { slug: 'a' } })).toBe(true)
    expect(canSendTestInvitation({ role: 'DIRECTION', organization: null })).toBe(false)
    expect(canSendTestInvitation({ role: 'STUDENT', organization: { slug: 'a' } })).toBe(false)
    expect(canSendTestInvitation(null)).toBe(false)
  })
})
