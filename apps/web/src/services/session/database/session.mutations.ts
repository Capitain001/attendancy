// src/services/session/database/session.mutations.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { markScheduleAbsences } from '@/services/attendance/database/attendance.mutations'
import { AUTO_CLOSE_DELAY } from '../constants'

type CheckInRPCResult = {
  sessionId:     string
  checkIn:       string
  isLate:        boolean
  locationId:    string | null
  checkInMethod: string
}

/**
 * Délègue à la RPC teacher_check_in (PostGIS) :
 *   - vérifie GPS si room a une Location active (ST_DWithin)
 *   - crée Session + met à jour Schedule.confirmed atomiquement
 * coords = null → méthode ADMIN_OVERRIDE, pas de vérification GPS.
 */
export async function startSession(
  scheduleId: string,
  coords: { lat: number; lng: number } | null,
) {
  const lat    = coords?.lat ?? 0
  const lng    = coords?.lng ?? 0
  const method = coords ? 'GPS' : 'ADMIN_OVERRIDE'

  const [raw] = await prisma.$queryRaw<[{ teacher_check_in: CheckInRPCResult }]>`
    SELECT teacher_check_in(
      ${scheduleId}::uuid,
      ${lat}::double precision,
      ${lng}::double precision,
      ${method}::text
    )
  `
  const data = raw.teacher_check_in
  return {
    sessionId:     data.sessionId,
    checkIn:       new Date(data.checkIn),
    isLate:        data.isLate,
    locationId:    data.locationId,
    checkInMethod: data.checkInMethod,
  }
}

/**
 * Primitive de clôture, manuelle ou automatique : Session + Schedule → COMPLETED.
 * tx-aware — à appeler dans une transaction parente. Ne touche à aucune présence.
 * La mise à jour exige status ACTIVE : retourne null si la séance vient d'être
 * close par un autre (prof et job en concurrence).
 * late-checkout → checkOut = schedule.endTime, jamais avant le checkIn.
 */
export async function endSession(
  scheduleId: string,
  tx: Prisma.TransactionClient = prisma,
  { automatic = false }: { automatic?: boolean } = {},
) {
  const record = await tx.session.findUnique({
    where: { scheduleId },
    select: {
      id: true,
      checkIn: true,
      schedule: { select: { endTime: true } },
    },
  })
  if (!record) throw new AppError({ message: 'Session introuvable.', code: ERROR_CODES.NOT_FOUND })

  const now      = new Date()
  const endTime  = record.schedule.endTime
  // En automatique, l'heure de passage du job n'a aucun sens métier
  const reached  = automatic || now > endTime ? endTime : now
  const checkOut = record.checkIn && record.checkIn > reached ? record.checkIn : reached
  const durationMinutes = record.checkIn
    ? Math.max(0, Math.floor((checkOut.getTime() - record.checkIn.getTime()) / 60_000))
    : 0

  const { count } = await tx.session.updateMany({
    where: { id: record.id, status: 'ACTIVE' },
    data: {
      status: 'COMPLETED',
      checkOut,
      checkOutMethod: automatic ? null : 'ADMIN_OVERRIDE',
      endedAutomatically: automatic,
      durationMinutes,
    },
  })
  if (count === 0) return null

  await tx.schedule.update({
    where: { id: scheduleId },
    data: { status: 'COMPLETED', statusChangedAt: now },
  })
  return { sessionId: record.id, checkOut, durationMinutes }
}

/**
 * Clôture les séances oubliées (déclencheur planifié, toutes organisations).
 * Les présences restent en attente : seul le prof les valide (finalizeSession).
 * Une transaction par séance : un échec ne bloque pas les autres.
 */
export async function closeOverdueSessions(now = new Date()) {
  const limit = new Date(now.getTime() - AUTO_CLOSE_DELAY * 60_000)
  const overdue = await prisma.session.findMany({
    where: {
      status: 'ACTIVE',
      // Échéance = max(fin prévue, démarrage) + délai
      OR: [{ checkIn: null }, { checkIn: { lte: limit } }],
      schedule: { endTime: { lte: limit }, deletedAt: null },
    },
    select: { scheduleId: true, schedule: { select: { orgId: true } } },
  })

  const closed: { scheduleId: string; orgId: string }[] = []
  for (const { scheduleId, schedule } of overdue) {
    try {
      const done = await prisma.$transaction(tx => endSession(scheduleId, tx, { automatic: true }))
      if (done) closed.push({ scheduleId, orgId: schedule.orgId })
    } catch (e) {
      console.error(`[closeOverdueSessions] ${scheduleId}`, e)
    }
  }
  return closed
}

/**
 * Clôture métier complète atomique : clôture + présences figées.
 * Tout ou rien — rollback si le marquage échoue.
 * Seul le prof de la séance peut clôturer. Vaut aussi validation d'une séance
 * close automatiquement. Un renvoi sur des présences déjà figées ne modifie
 * rien (la nouvelle liste est ignorée) et répond comme un succès.
 */
export async function finalizeSession(
  scheduleId: string,
  actor: { orgId: string; teacherId: string },
  closing: Parameters<typeof markScheduleAbsences>[2] = {},
) {
  return prisma.$transaction(async tx => {
    const owned = await tx.schedule.findFirst({
      where: { id: scheduleId, ...actor },
      select: { session: { select: { id: true, status: true } } },
    })
    if (!owned?.session) throw new AppError({ message: 'Séance introuvable.', code: ERROR_CODES.NOT_FOUND })
    if (owned.session.status === 'CANCELED') throw new AppError({ message: 'Séance annulée.', code: ERROR_CODES.BAD_REQUEST })

    // Sans effet si le job l'a close entre-temps : la validation ci-dessous reste due
    if (owned.session.status === 'ACTIVE') await endSession(scheduleId, tx)

    const sessionId = owned.session.id
    // Verrou métier : une seule requête peut figer les présences
    const { count } = await tx.session.updateMany({
      where: { id: sessionId, status: 'COMPLETED', attendanceValidatedAt: null },
      data: { attendanceValidatedAt: new Date() },
    })
    const stored = await tx.session.findUnique({
      where: { id: sessionId },
      select: { durationMinutes: true },
    })
    const closed = { sessionId, durationMinutes: stored?.durationMinutes ?? 0 }

    if (count === 0) {
      return {
        ...closed,
        alreadyCompleted: true,
        presentUserIds: [] as string[],
        absentUserIds: [] as string[],
        excusedUserIds: [] as string[],
        absentStudentIds: [] as string[],
        audience: 0,
      }
    }

    const marked = await markScheduleAbsences(scheduleId, tx, closing)
    return { ...closed, ...marked, alreadyCompleted: false }
  })
}
