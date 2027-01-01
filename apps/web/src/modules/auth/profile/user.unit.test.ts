// Le téléphone vide doit rester NULL (User.phone est unique).
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ upsert: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { user: { upsert: mocks.upsert } } }))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.test', app_metadata: {} } } }),
      updateUser: async () => ({ error: null }),
    },
  }),
}))
vi.mock('@/modules/user', () => ({ getRoleProfileKey: vi.fn() }))
vi.mock('@/modules/user/access', () => ({ syncUserOrganizationProfile: vi.fn() }))
vi.mock('@/modules/auth/members/utils', () => ({ createRoleSpecificEntity: vi.fn() }))

import { upsertUserProfile } from './user'

const base = { firstName: 'Ama', lastName: 'Doe', sex: 'FEMALE' as const, dateOfBirth: '2000-01-01' }

describe('upsertUserProfile', () => {
  it.each(['', '   ', undefined])('enregistre NULL pour le téléphone %o', async (phone) => {
    await upsertUserProfile({ ...base, phone })
    const args = mocks.upsert.mock.lastCall![0]
    expect(args.create.phone).toBeNull()
    expect(args.update.phone).toBeNull()
  })
})
