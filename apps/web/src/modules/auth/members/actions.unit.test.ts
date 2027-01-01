// Création du mot de passe d'un invité : la redirection attend completeSignup.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  completeSignup: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { updateUser: mocks.updateUser } }),
}))
vi.mock('./complete-signup', () => ({ completeSignup: mocks.completeSignup }))
vi.mock('@/modules/user', () => ({ getUserInfo: vi.fn() }))

import { signupMemberAction } from './actions'

function form() {
  const data = new FormData()
  data.set('password', 'motdepasse1')
  data.set('confirmPassword', 'motdepasse1')
  return data
}

describe('signupMemberAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateUser.mockResolvedValue({ error: null })
    mocks.completeSignup.mockResolvedValue({ data: { userId: 'u1' } })
  })

  it('redirige après un completeSignup réussi', async () => {
    await signupMemberAction(null, form())
    expect(mocks.redirect).toHaveBeenCalledOnce()
  })

  it('affiche l’erreur de completeSignup sans rediriger', async () => {
    mocks.completeSignup.mockResolvedValue({ error: 'Cette invitation a expiré' })
    expect(await signupMemberAction(null, form())).toEqual({ error: 'Cette invitation a expiré' })
    expect(mocks.redirect).not.toHaveBeenCalled()
  })

  it('permet de réessayer avec le mot de passe déjà posé', async () => {
    mocks.updateUser.mockResolvedValue({ error: { code: 'same_password', message: 'same' } })
    await signupMemberAction(null, form())
    expect(mocks.completeSignup).toHaveBeenCalledOnce()
  })
})
