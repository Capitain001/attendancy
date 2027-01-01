// Le lien simulé n'existe qu'avec AUTH_TEST=1 hors production.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ verifyOtp: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { verifyOtp: mocks.verifyOtp } }),
}))
vi.mock('@/modules/user', () => ({ getUserInfo: vi.fn() }))

import { GET } from './route'

const request = () =>
  new NextRequest('http://localhost:3000/test/auth/open?type=recovery&token_hash=abc')

describe('GET /test/auth/open', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it('répond 404 en production, même avec AUTH_TEST=1', async () => {
    vi.stubEnv('AUTH_TEST', '1')
    vi.stubEnv('NODE_ENV', 'production')
    expect((await GET(request())).status).toBe(404)
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })

  it('répond 404 sans AUTH_TEST', async () => {
    vi.stubEnv('AUTH_TEST', '')
    expect((await GET(request())).status).toBe(404)
  })

  it('ouvre la session et mène au nouveau mot de passe', async () => {
    vi.stubEnv('AUTH_TEST', '1')
    mocks.verifyOtp.mockResolvedValue({ error: null })
    const response = await GET(request())
    expect(response.headers.get('location')).toBe('http://localhost:3000/auth/update-password')
  })
})
