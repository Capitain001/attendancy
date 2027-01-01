// src/services/admission/access.ts
import 'server-only'

import type { Organization } from '@attendancy/user'
import { getUserAccess, updateUserAccess } from '@/modules/user/access'

/**
 * Met à jour l'organisation active de l'élève dans ses accès.
 * L'espace actif existant n'est jamais changé ; si l'organisation rejointe
 * est déjà l'active, on fusionne pour conserver les autres IDs de profil.
 */
export async function grantStudentOrgAccess(
  studentUserId: string,
  organization: { id: string; name: string; slug: string | undefined; type: NonNullable<Organization['type']>; studentId: string },
) {
  const access = await getUserAccess(studentUserId)
  const hasActiveOrg = !!access.organization?.id
  const isActiveOrg = access.organization?.id === organization.id

  if (!hasActiveOrg) {
    await updateUserAccess(studentUserId, {
      role: 'STUDENT',
      organization,
      ...(access.status !== 'SUSPENDED' && { status: 'ACTIVE' }),
    })
    return
  }

  if (isActiveOrg) {
    await updateUserAccess(studentUserId, {
      organization: { ...access.organization, ...organization },
      ...(access.status === 'INACTIVE' && { status: 'ACTIVE' }),
    })
  }
}
