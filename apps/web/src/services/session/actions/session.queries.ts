// src/services/session/actions/session.queries.ts
'use server'
import * as v from 'valibot'
import { startOfDay, endOfDay } from 'date-fns'
import { ERRORS } from '@/config'
import { authAccess } from '@/services/auth'
import { getTeacherNextSchedule, getActiveSessions, getOrgDaySchedulesWithSession, getSessionReport , getTeacherPastSessions, getSessionIdBySchedule} from '../database'
import { getTeacherPastSessionsSchema } from '../validation'
import type { GetTeacherPastSessionsInput } from '../validation'
import { mockGetTeacherPastSessions } from '@/data/mocks/mock.session'

export async function getTeacherPastSessionsAction(input: GetTeacherPastSessionsInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data

  const parsed = v.safeParse(getTeacherPastSessionsSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  // teacherId vient du client (action exposée en RPC) : sans cette garde, n'importe quel
  // utilisateur de l'org pourrait lire les séances d'un autre enseignant. Seule la
  // direction peut consulter celles d'autrui, les autres ne voient que les leurs.
  const isStaff = user.role === 'DIRECTION' || user.role === 'ADMIN'
  if (!isStaff && parsed.output.teacherId !== user.organization?.teacherId) {
    return { error: ERRORS.AUTH.FORBIDDEN }
  }

  try {
    return { data: await getTeacherPastSessions(parsed.output.teacherId, orgId, parsed.output.page) }
    // return {data:mockGetTeacherPastSessions}
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function getActiveSessionsAction() {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  try {
    return { data: await getActiveSessions(orgId) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function getDirectionSessionsAction() {
  const auth = await authAccess({ requiredRole: ['DIRECTION', 'ADMIN'] })
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  try {
    const now = new Date()
    return { data: await getOrgDaySchedulesWithSession(orgId, startOfDay(now), endOfDay(now)) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

/** Sessions de l'org pour une date donnée (ISO string, défaut = aujourd'hui). */
export async function getDirectionSessionsByDateAction(dateStr?: string) {
  const auth = await authAccess({ requiredRole: ['DIRECTION', 'ADMIN'] })
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  try {
    const date = dateStr ? new Date(dateStr) : new Date()
    return { data: await getOrgDaySchedulesWithSession(orgId, startOfDay(date), endOfDay(date)) }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

export async function getTeacherNextScheduleAction() {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data

  const teacherId = user.organization?.teacherId
  if (!teacherId) return { error: 'Profil enseignant introuvable' }

  try {
    return { data: await getTeacherNextSchedule(teacherId, orgId) ?? null }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}


export async function getSessionReportAction(sessionId: string) {
  const auth = await authAccess({ requiredRole: ['TEACHER', 'DIRECTION', 'ADMIN'] })
  if (!auth.data) return { error: auth.error }
  const { orgId, user } = auth.data

  try {
    const report = await getSessionReport(sessionId, orgId)
    if (!report) return { error: 'Session introuvable' }

    if (
      user.role === 'TEACHER' &&
      user.organization?.teacherId !== report.schedule.teacherId
    ) {
      return { error: 'Accès non autorisé à cette session' }
    }

    return { data: report }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}

// Même rapport que getSessionReportAction (et mêmes droits), à partir de la séance planifiée.
export async function getScheduleReportAction(scheduleId: string) {
  const auth = await authAccess({ requiredRole: ['TEACHER', 'DIRECTION', 'ADMIN'] })
  if (!auth.data) return { error: auth.error }

  try {
    const session = await getSessionIdBySchedule(scheduleId, auth.data.orgId)
    if (!session) return { error: 'Aucune présence enregistrée pour cette séance' }
    return getSessionReportAction(session.id)
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}
