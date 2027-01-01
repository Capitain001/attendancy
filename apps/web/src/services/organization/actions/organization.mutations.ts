// src/services/organization/actions/organization.mutations.ts
'use server'

import { buildError } from '@/utils/server/error'
import { redirect } from 'next/navigation'
import * as v from 'valibot'
import { ERRORS, ORG_INFO_URL, ORG_PROFILE_URL } from '@/config'
import { redirectUser } from '@/config/redirects'
import { PERSONAL_ROLES, type PersonalRole } from '@/modules/auth/constants'
import { getAuthorization } from '@/modules/auth/persmission/autorization'
import { getRoleProfileKey, getUserInfo } from '@/modules/user'
import { setUserAccess } from '@/modules/user/access'
import { logAuditAsync } from '@/services/audit'
import { authAccess } from '@/services/auth'
import { getOrganizationSnapshot } from '@/services/user-organization/server'
import type { Role } from '@attendancy/user'
import {
  createOrgWithDefaults,
  setMemberStatusWithAudit,
  setOrgDetails,
  updateOrganization,
  updateOrgLogo,
} from '../database'
import type { OrgDetails } from '../types'
import { orgSetupSchema, updateOrgIdentitySchema } from '../validation'
import type { OrgSetupInput, UpdateOrgIdentityInput } from '../validation'

// Cas spécial : l'utilisateur n'a pas encore d'org — authAccess exige orgId et échouerait.
// On passe par getUserInfo directement + getAuthorization pour vérifier role/function.
export async function createOrgAction(input: OrgSetupInput) {
  console.log('createOrgAction: user authorized for org creation')
  const user = await getUserInfo()
  console.log('createOrgAction: user info retrieved', user?.id)
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }

  const authCheck = getAuthorization(user, 'DIRECTION', 'PRINCIPAL')
  if (authCheck.error) return { error: authCheck.error }

  console.log('createOrgAction: user authorized for org creation', user.id)
  const parsed = v.safeParse(orgSetupSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    const { org, directionId } = await createOrgWithDefaults({
      userId: user.id,
      name: parsed.output.name,
      slug: parsed.output.slug,
      email: parsed.output.email,
    })

    const orgSnapshot = {
      id: org.id,
      name: org.name,
      slug: org.slug,
      type: 'INSTITUTION' as const,
      responsable: true as const,
      directionId,
    }

    await setUserAccess({ status: 'ACTIVE', organization: orgSnapshot })
    logAuditAsync({ userId: user.id, action: 'CREATE', resource: 'ORGANIZATION', resourceId: org.id, orgId: org.id })

    return { data: { slug: org.slug } }
  } catch (e) {
    return buildError(e)
  }
}

// Édition identité par DIRECTION/PRINCIPAL : name, email, domain, logo uniquement.
export async function updateOrgIdentityAction(input: UpdateOrgIdentityInput) {
  const auth = await authAccess({ requiredRole: 'DIRECTION', requiredFunction: 'PRINCIPAL', allowPersonalOrg: true })
  if (!auth.data) return { error: auth.error }

  const { user, orgId } = auth.data

  const parsed = v.safeParse(updateOrgIdentitySchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    // 1. Update BDD (retourne { id, slug, name })
    const org = await updateOrganization(orgId, parsed.output)

    // 2. Resynchronisation du snapshot actif depuis la base
    const snapshot = await getOrganizationSnapshot(user.id, orgId)
    if (snapshot) {
      await setUserAccess({ organization: snapshot })
    }

    logAuditAsync({ userId: user.id, action: 'UPDATE', resource: 'ORGANIZATION', resourceId: orgId, orgId })

    return { data: org }
  } catch (e) {
    return buildError(e)
  }
}

// Mise à jour des détails (infos contact, champs personnalisés) par DIRECTION.
export async function setOrgDetailsAction(details: OrgDetails) {
  const auth = await authAccess({ requiredRole: 'DIRECTION' })
  if (!auth.data) return { error: auth.error }
  const { user, orgId } = auth.data

  try {
    await setOrgDetails(orgId, details)
    return { data: { ...user.organization, details } }
  } catch (e) {
    return buildError(e)
  }
}

export async function setCurrentOrganizationAction(organizationId: string): Promise<void> {
  const user = await getUserInfo()
  if (!user?.id) redirect('/login')

  const organization = await getOrganizationSnapshot(user.id, organizationId)
  if (!organization) redirect(`${ORG_INFO_URL}?error=unavailable`)
  if (!organization.slug) redirect('/auth/org/setup')

  try {
    await setUserAccess({ organization })
  } catch {
    redirect(`${ORG_INFO_URL}?error=switch`)
  }

  redirect(redirectUser({ ...user, organization }))
}

export async function selectOrganizationProfileAction(
  organizationId: string,
  role: Role,
): Promise<void> {
  const user = await getUserInfo()
  if (!user?.id) redirect('/login')

  const chooserUrl = `${ORG_PROFILE_URL}?organizationId=${encodeURIComponent(organizationId)}`
  const allowedRoles: readonly Role[] = ['TEACHER', 'STUDENT', 'PARENT', 'DIRECTION', 'ADMIN', 'GUEST']
  if (!allowedRoles.includes(role)) {
    redirect(`${chooserUrl}&error=unavailable`)
  }

  const organization = await getOrganizationSnapshot(user.id, organizationId)
  const profileField = role === 'GUEST' ? null : getRoleProfileKey(role)
  const isCurrentProfile = user.organization?.id === organizationId && user.role === role
  const hasProfile = profileField ? Boolean(organization?.[profileField]) : false

  if (!organization
    || (organization.type === 'PERSONAL' && !(PERSONAL_ROLES as readonly string[]).includes(role))
    || (!hasProfile && !isCurrentProfile)) {
    redirect(`${chooserUrl}&error=unavailable`)
  }
  if (!organization.slug) redirect('/auth/org/setup')

  try {
    await setUserAccess({
      role,
      organization,
    })
  } catch {
    redirect(`${chooserUrl}&error=switch`)
  }

  redirect(redirectUser({ ...user, role, organization }))
}

export async function updateOrgLogoAction(logoUrl: string) {
  const auth = await authAccess({ requiredRole: 'DIRECTION' })
  if (!auth.data) return { error: auth.error }
  const { user, orgId } = auth.data

  try {
    const organization = await updateOrgLogo(orgId, logoUrl)

    // Le logo fait partie du snapshot actif : on le relit en base
    const snapshot = await getOrganizationSnapshot(user.id, orgId)
    if (snapshot) {
      await setUserAccess({ organization: snapshot })
    }

    return { data: organization }
  } catch (e) {
    return buildError(e)
  }
}

// Activation/désactivation d'un membre — ADMIN+ requis.
export async function setMemberStatusAction(params: {
  userId: string
  role: 'STUDENT' | 'TEACHER'
  status: 'ACTIVE' | 'INACTIVE'
  profileId?: string
}) {
  const auth = await authAccess({ requiredRole: 'ADMIN' })
  if (!auth.data) return { error: auth.error }
  const { user, orgId } = auth.data

  try {
    return {
      data: await setMemberStatusWithAudit({
        orgId,
        userId: params.userId,
        role: params.role,
        status: params.status,
        actorUserId: user.id,
        profileId: params.profileId,
      }),
    }
  } catch (e) {
    return buildError(e)
  }
}