// src/services/session/database/token.mutations.ts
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
  if (!session) throw new Error('Session introuvable.')
  if (session.status !== 'ACTIVE') throw new Error("La session n'est pas active.")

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
  if (!result) throw new Error('Token invalide.')
  if (result.isExpired) throw new Error('Ce QR code a expiré. Demandez au professeur d\'en générer un nouveau.')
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
    throw new Error('Position requise pour cette salle. Autorisez la localisation puis réessayez.')
  }

  const [check] = await prisma.$queryRaw<{ is_within: boolean }[]>`
    SELECT v.is_within
    FROM "public"."Location" l
    CROSS JOIN LATERAL verify_point_in_radius(
      l.position, l.radius, ${coords.lat}::double precision, ${coords.lng}::double precision
    ) v
    WHERE l.id = ${location.id}::uuid
  `
  if (!check?.is_within) throw new Error('Vous êtes hors de la zone de la salle.')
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
  if (!attendee) throw new Error("Vous n'êtes pas attendu à cette séance.");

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
