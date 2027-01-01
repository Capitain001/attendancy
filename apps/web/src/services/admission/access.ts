// src/services/admission/access.ts
import 'server-only'

import { ERROR_CODES } from '@/config'
import { getUserAccess, updateUserAccess } from '@/modules/user/access'
import { getOrganizationSnapshot } from '@/services/user-organization/server'
import { AppError } from '@/utils/server/error'

/**
 * Met à jour l'organisation active de l'élève dans ses accès, depuis la base.
 * L'espace actif existant n'est jamais changé : si l'élève est actif ailleurs,
 * rien n'est écrit.
 *
 * @throws sans adhésion ACTIVE à l'organisation rejointe
 */
export async function grantStudentOrgAccess(studentUserId: string, orgId: string) {
  const access = await getUserAccess(studentUserId)
  const activeOrgId = access.organization?.id
  if (activeOrgId && activeOrgId !== orgId) return

  // Tous les profils de l'organisation, pas seulement le profil élève
  const organization = await getOrganizationSnapshot(studentUserId, orgId)
  if (!organization) {
    throw new AppError({ message: 'Aucune adhésion active à cette organisation', code: ERROR_CODES.NOT_FOUND })
  }

  if (!activeOrgId) {
    await updateUserAccess(studentUserId, {
      role: 'STUDENT',
      organization,
      ...(access.status !== 'SUSPENDED' && { status: 'ACTIVE' }),
    })
    return
  }

  await updateUserAccess(studentUserId, {
    organization,
    ...(access.status === 'INACTIVE' && { status: 'ACTIVE' }),
  })
}
