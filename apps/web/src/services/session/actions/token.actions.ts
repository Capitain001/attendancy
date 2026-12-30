// src/services/session/actions/token.actions.ts
'use server'
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import * as v from 'valibot'
import { ERRORS } from '@/config'
import { authAccess } from '@/services/auth'
import { assertScheduleAccess } from '../database'
import { createSessionToken, recordStudentAttendance, validateSessionToken } from '../database/token.mutations'
import { getCurrentStudentId } from '@/services/student'

const coordsSchema = v.optional(v.object({
  lat: v.pipe(v.number(), v.minValue(-90), v.maxValue(90)),
  lng: v.pipe(v.number(), v.minValue(-180), v.maxValue(180)),
}))

export async function generateTokenAction(sessionId: string) {
  const auth = await authAccess({ requiredRole: ['TEACHER', 'DIRECTION'] })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data
  const teacherId = user.organization?.teacherId

  try {
    await assertScheduleAccess({
      orgId,
      session: { is: { id: sessionId } },
      ...(teacherId && { teacherId }),
    })
    return { data: await createSessionToken(sessionId) }
  } catch (e) {
    return buildError(e)
  }
}


// ─── attendAction ─────────────────────────────────────────────────────────────

/**
 * Appelée depuis la page /attend?token=xxx après connexion étudiant.
 * Valide le token et enregistre la présence (PENDING).
 */

export async function attendAction(
  token: string,
  coords?: { lat: number; lng: number }
) {

  // Seuls les étudiants peuvent s'enregistrer via token
  const auth = await authAccess({ requiredRole: ['STUDENT'] })
  if (!auth.data) return { error: auth.error }

  const { orgId } = auth.data
  const parsed = v.safeParse(coordsSchema, coords)
  if (!parsed.success) return { error: 'Position invalide.' }

  try {

    // ✅ remplacement ici
    const studentId = await getCurrentStudentId()
    if (!studentId) throw new AppError({ message: "Profil étudiant introuvable.", code: ERROR_CODES.NOT_FOUND });

    // Valide le token
    const { scheduleId } = await validateSessionToken(token);

    // Enregistre la présence
    const data = await recordStudentAttendance(scheduleId, studentId, orgId, parsed.output);

    return { data };
  } catch (error) {
    console.error("[attendAction]", error);
    return buildError(error);
  }
}
