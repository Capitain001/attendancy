// src/app/auth/org/memberships.unit.test.ts
import { describe, expect, it } from 'vitest'
import { hasRoleProfile, type Membership } from './memberships'

const membership: Membership = {
  organization: { id: 'org-1', name: 'Lycée', slug: null, logo: null, type: 'INSTITUTION' },
  user: {
    teacher: [{ orgId: 'org-2' }, { orgId: 'org-1' }],
    student: [{ orgId: 'org-2' }],
    parent: [],
    direction: [],
  },
}

describe('hasRoleProfile', () => {
  it("rattache uniquement les profils de l'organisation", () => {
    expect(hasRoleProfile(membership, 'TEACHER')).toBe(true)
    expect(hasRoleProfile(membership, 'STUDENT')).toBe(false)
  })

  it('ignore les rôles sans profil', () => {
    expect(hasRoleProfile(membership, 'ADMIN')).toBe(false)
    expect(hasRoleProfile(membership, 'GUEST')).toBe(false)
  })
})
