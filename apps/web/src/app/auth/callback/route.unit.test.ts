// Branches du callback d'authentification, sans email ni Supabase.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  exchange: vi.fn(),
  getUserInfo: vi.fn(),
  createUserRecord: vi.fn(),
}))

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: mocks.exchange } }),
}))
vi.mock('@/modules/user', () => ({ getUserInfo: mocks.getUserInfo }))
vi.mock('@/modules/auth/database', () => ({ createUserRecord: mocks.createUserRecord }))

import { GET } from './route'

// Chemin + query de la redirection renvoyée
async function visit(query: string) {
  const response = await GET(new NextRequest(`http://localhost:3000/auth/callback${query}`))
  const url = new URL(response.headers.get('location')!)
  return url.pathname + url.search
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.exchange.mockResolvedValue({ error: null })
    mocks.getUserInfo.mockResolvedValue({ id: 'u1', email: 'a@b.test', role: 'GUEST', function: 'MEMBER' })
  })

  it('crée la ligne User d’un compte Google neuf sans `next`', async () => {
    expect(await visit('?code=abc')).toBe('/auth/org/info')
    expect(mocks.createUserRecord).toHaveBeenCalledWith({ id: 'u1', email: 'a@b.test' })
  })

  it('suit `next` quand il est interne', async () => {
    expect(await visit('?code=abc&next=%2Fjoin%2FX1')).toBe('/join/X1')
  })

  it('envoie un lien d’inscription expiré vers link-expired', async () => {
    expect(await visit('?error=access_denied&error_code=otp_expired')).toBe('/auth/link-expired')
  })

  it('envoie un lien de réinitialisation expiré vers la demande d’un nouveau lien', async () => {
    expect(await visit('?next=%2Fauth%2Fupdate-password&error=access_denied&error_code=otp_expired'))
      .toBe('/auth/forgot-password?error=expired')
  })

  it('signale sur /login un code non échangeable', async () => {
    mocks.exchange.mockResolvedValue({ error: new Error('bad code') })
    expect(await visit('?code=abc')).toBe('/login?error=callback_failed')
  })
})
