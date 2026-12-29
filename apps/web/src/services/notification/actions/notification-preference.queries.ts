'use server'

import { buildError } from '@/utils/server/error'
import { ERRORS } from '@/config'
import { authAccess } from '@/services/auth'
import { getCourseReminderDelays } from '../database'

// Réglable par le prof seulement pour l'instant ; les étudiants gardent la valeur par défaut
export async function getCourseReminderPreferenceAction() {
  const auth = await authAccess({ requiredRole: 'TEACHER', allowPersonalOrg: true })
  if (!auth.data) return { error: auth.error }

  try {
    const delays = await getCourseReminderDelays([auth.data.user.id])
    return { data: { courseReminderDelay: delays.get(auth.data.user.id) ?? null } }
  } catch (e) {
    return buildError(e)
  }
}
