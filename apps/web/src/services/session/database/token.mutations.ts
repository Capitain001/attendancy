// src/services/session/database/token.mutations.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from '@/lib/prisma'
import { buildSessionUrl } from '@/config/url'
import { getExpectedAttendees } from '@/services/attendance/database/attendance.queries'

const TOKEN_DURATION_MINUTES = 15

type CreateTokenResult = {
  token: string
  expiresAt: Date
}

type ValidateTokenResult = {
  sessionId: string
  scheduleId: string
  isExpired: boolean
}

export async function createSessionToken(sessionId: string) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { id: true, status: true },
  })
  if (!session) throw new AppError({ message: 'Session introuvable.', code: ERROR_CODES.NOT_FOUND })
  if (session.status !== 'ACTIVE') throw new AppError({ message: "La session n'est pas active.", code: ERROR_CODES.BAD_REQUEST })

  const [result] = await prisma.$queryRaw<CreateTokenResult[]>`
    SELECT token::text, "expiresAt"
    FROM create_session_token(${sessionId}::uuid, ${TOKEN_DURATION_MINUTES}::int)
  `
  return {
    token: result.token,
    expiresAt: result.expiresAt,
    url: buildSessionUrl(result.token),
  }
}

export async function validateSessionToken(token: string) {
  const [result] = await prisma.$queryRaw<ValidateTokenResult[]>`
    SELECT "sessionId"::text, "scheduleId"::text, "isExpired"
    FROM validate_session_token(${token}::uuid)
  `
  if (!result) throw new AppError({ message: 'Token invalide.', code: ERROR_CODES.BAD_REQUEST })
  if (result.isExpired) throw new AppError({ message: 'Ce QR code a expiré. Demandez au professeur d\'en générer un nouveau.', code: ERROR_CODES.BAD_REQUEST })
  return { sessionId: result.sessionId, scheduleId: result.scheduleId }
}




// ─── Zone de la salle ─────────────────────────────────────────────────────────

type Coords = { lat: number; lng: number }

/**
 * Refuse un étudiant hors du rayon du lieu de la salle.
 * Sans lieu actif rattaché à la salle : aucune vérification (même règle que teacher_check_in).
 */
async function assertInRoomZone(scheduleId: string, coords?: Coords) {
  const schedule = await prisma.schedule.findUnique({
    where: { id: scheduleId },
    select: { room: { select: { location: { select: { id: true, active: true } } } } },
  })
  const location = schedule?.room.location
  if (!location?.active) return

  if (!coords) {
    throw new AppError({ message: 'Position requise pour cette salle. Autorisez la localisation puis réessayez.', code: ERROR_CODES.BAD_REQUEST })
  }

  const [check] = await prisma.$queryRaw<{ is_within: boolean }[]>`
    SELECT v.is_within
    FROM "public"."Location" l
    CROSS JOIN LATERAL verify_point_in_radius(
      l.position, l.radius, ${coords.lat}::double precision, ${coords.lng}::double precision
    ) v
    WHERE l.id = ${location.id}::uuid
  `
  if (!check?.is_within) throw new AppError({ message: 'Vous êtes hors de la zone de la salle.', code: ERROR_CODES.BAD_REQUEST })
}

// ─── recordStudentAttendance ──────────────────────────────────────────────────

/**
 * Enregistre la présence d'un étudiant après validation du token.
 * Status initial : PENDING (en attente de confirmation du prof).
 * Idempotent : si déjà enregistré, retourne l'entrée existante.
 */
export async function recordStudentAttendance(
  scheduleId: string,
  studentId: string,
  orgId:string,
  coords?: Coords,
) {
  // Classe entière ou seul groupe de la séance, inscriptions actives.
  const attendee = (await getExpectedAttendees(scheduleId)).find((a) => a.studentId === studentId);
  if (!attendee) throw new AppError({ message: "Vous n'êtes pas attendu à cette séance.", code: ERROR_CODES.BAD_REQUEST });

  const existing = await prisma.attendance.findUnique({
    where: { scheduleId_studentId: { scheduleId, studentId } },
    select: { id: true, status: true },
  });

  if (existing) return { id: existing.id, status: existing.status, alreadyRecorded: true };

  await assertInRoomZone(scheduleId, coords);

  const attendance = await prisma.attendance.create({
    data: {
      scheduleId,
      studentId,
      enrollmentId: attendee.enrollmentId,
      status: "PENDING",
      orgId
    },
    select: { id: true, status: true  },
  });
  return {...attendance , alreadyRecorded:false}
}
