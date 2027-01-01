// src/app/auth/org/memberships.ts
// Lecture des adhésions pour l'affichage des pages `auth/org`.
import type { GetUserActiveOrganizationsDto } from '@/services/user-organization'
import type { Role } from '@attendancy/user'

export type Membership = GetUserActiveOrganizationsDto[number]

// Rôles qui ont un profil propre à une organisation
const PROFILE_RELATION = {
  TEACHER: 'teacher',
  STUDENT: 'student',
  PARENT: 'parent',
  DIRECTION: 'direction',
} as const satisfies Partial<Record<Role, keyof Membership['user']>>

/** Vrai si l'utilisateur a un profil pour ce rôle dans l'organisation de l'adhésion. */
export function hasRoleProfile({ organization, user }: Membership, role: Role) {
  const relation = PROFILE_RELATION[role as keyof typeof PROFILE_RELATION]
  if (!relation) return false

  return user[relation].some((profile) => profile.orgId === organization.id)
}
