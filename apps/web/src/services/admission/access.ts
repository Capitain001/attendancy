// src/services/admission/access.ts
import 'server-only'

import type { Organization } from '@attendancy/user'
import { getUserAccess, updateUserAccess } from '@/modules/user/access'

/**
 * Ajoute l'organisation aux accès de l'élève, en fusionnant avec les siennes.
 * L'espace actif existant n'est jamais changé.
 */
export async function grantStudentOrgAccess(
  studentUserId: string,
  organization: { id: string; name: string; slug: string | undefined; type: NonNullable<Organization['type']>; studentId: string },
) {
  const access = await getUserAccess(studentUserId)
  const current = access.organizations ?? []
  const merged = { ...current.find((org) => org.id === organization.id), ...organization }
  const hasActiveOrg = !!access.organization?.id
  const isActiveOrg = access.organization?.id === organization.id

  await updateUserAccess(studentUserId, {
    organizations: [...current.filter((org) => org.id !== organization.id), merged],
    ...(isActiveOrg && { organization: merged }),
    ...(!hasActiveOrg && {
      role: 'STUDENT',
      organization: merged,
      ...(access.status !== 'SUSPENDED' && { status: 'ACTIVE' }),
    }),
  })
}
