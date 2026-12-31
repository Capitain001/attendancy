'use server'

import * as v from 'valibot'
import { getUserInfo } from '@/modules/user'
import { isClassAccessOpen } from '@/services/class-access/policy'
import { getClassAccessByCode } from '@/services/class-access/server'
import { buildError } from '@/utils/server/error'
import { isClassOpenForEnrollment } from '../policy'
import { classCodeSchema } from '../validation'
import type { ClassCodeInput } from '../validation'

// Aperçu avant de rejoindre : un élève sans organisation doit pouvoir le lire,
// d'où getUserInfo et non authAccess.
export async function getJoinableClassAction(input: ClassCodeInput) {
  const user = await getUserInfo()
  if (!user?.id) return { error: 'Non authentifié' }

  const parsed = v.safeParse(classCodeSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  try {
    const access = await getClassAccessByCode(parsed.output.code)
    if (!access) return { error: 'Code invalide' }

    return {
      data: {
        className: access.class.name,
        orgName: access.organization.name,
        requiresApproval: access.requiresApproval,
        isJoinable: isClassAccessOpen(access.openUntil, new Date()) && isClassOpenForEnrollment(access.class),
      },
    }
  } catch (e) {
    return buildError(e)
  }
}
