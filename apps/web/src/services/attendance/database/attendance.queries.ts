// src/services/attendance/database/attendance.queries.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from "@/lib/prisma";
import { AttendanceStatus } from "@/generated/prisma/browser";
import { computeAttendanceRate, type AttendanceCounts } from "../policy";
import { completedScheduleWhere } from "./filter";
import type { GetTeacherStudentAttendanceOutput } from "../validation";

/**
 * Présences d'une séance, cloisonnées par organisation.
 * `teacherId` limite en plus la lecture aux séances de cet enseignant.
 */
export async function getScheduleAttendances(
    scheduleId: string,
    { orgId, teacherId }: { orgId: string; teacherId?: string }
  ) {
    return prisma.attendance.findMany({
      where: {
        scheduleId,
        orgId,
        // Attendance et Schedule sont cloisonnés chacun de leur côté
        schedule: { orgId, ...(teacherId ? { teacherId } : {}) },
      },
  
      select: {
        id: true,
        status: true,
        recordedAt: true,
  
        student: {
          select: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                avatar_url: true,
              },
            },
          },
        },
      },
  
      orderBy: {
        recordedAt: "asc",
      },
    });
  }

/**
 * Historique de présence d'un étudiant (lecture espace étudiant).
 * Attendance n'a pas d'orgId ? scope relationnel via `schedule.orgId`.
 */
export async function getStudentAttendances(
  studentId: string,
  orgId: string,
  options: { completedOnly?: boolean } = {},
) {
  return prisma.attendance.findMany({
    where: {
      studentId,
      schedule: {
        orgId,
        ...(options.completedOnly ? completedScheduleWhere : {}),
      },
    },
    select: {
      id: true,
      status: true,
      recordedAt: true,
      schedule: {
        select: {
          id: true,
          startTime: true,
          endTime: true,
          course: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { schedule: { startTime: "desc" } },
    take: 100,
  });
}

/**
 * Présence d'un étudiant pour un schedule donné (null = aucune ligne).
 * Champs utiles à l'écran (statut + quand scanné + note/détail), pas juste le statut.
 * Attendance n'a pas d'orgId ? scope relationnel via `schedule.orgId`.
 */
export async function getUserAttendance(
  studentId: string,
  scheduleId: string,
  orgId: string,
) {
  return prisma.attendance.findFirst({
    where: { studentId, scheduleId, schedule: { orgId } },
    select: {
      id: true,
      status: true,
      recordedAt: true,
      notes: true,
      details: true,
    },
  });
}

/**
 * Comptes de présence par statut pour un étudiant (taux non borné  D4).
 * Le calcul du taux (numérateur/dénominateur) reste chez le consommateur via `policy.ts`.
 * `range` (optionnel) borne sur `schedule.startTime`  ex. comptes du jour.
 */
type AttendanceCountsFilter = {
  classId?: string;
  courseId?: string;
  groupIds?: string[];
  range?: { start: Date; end: Date };
};

export async function getStudentAttendanceStatusCounts(
  studentId: string,
  orgId: string,
  filter: AttendanceCountsFilter = {},
): Promise<Record<AttendanceStatus, number>> {
  const { classId, courseId, groupIds, range } = filter;
  const rows = await prisma.attendance.groupBy({
    by: ["status"],
    where: {
      studentId,
      schedule: {
        orgId,
        ...completedScheduleWhere,
        ...(classId ? { classId } : {}),
        ...(courseId ? { courseId } : {}),
        ...(groupIds
          ? {
              OR: [
                { groupId: null },
                ...(groupIds.length > 0 ? [{ groupId: { in: groupIds } }] : []),
              ],
            }
          : {}),
        ...(range && { startTime: { gte: range.start, lte: range.end } }),
      },
    },
    _count: { _all: true },
  });

  const counts = Object.values(AttendanceStatus).reduce(
    (acc, status) => ({ ...acc, [status]: 0 }),
    {} as Record<AttendanceStatus, number>,
  );

  for (const row of rows) {
    counts[row.status] = (row._count as { _all: number })._all;
  }

  return counts;
}

/**
 * Taux d'assiduité de TOUS les étudiants d'une org en une requête (groupBy).
 * Sert l'annuaire direction (P-23) : repérer les décrocheurs sans N requêtes.
 * Retour indexé par studentId : taux hors PENDING (null si dénominateur 0),
 * total absences, nb de séances décomptées (dénominateur).
 */
export async function getOrgStudentAttendanceRates(
  orgId: string,
): Promise<Record<string, { rate: number | null; absent: number; denominator: number }>> {
  const rows = await prisma.attendance.groupBy({
    by: ["studentId", "status"],
    where: { schedule: { orgId, ...completedScheduleWhere } },
    _count: { _all: true },
  });

  const byStudent: Record<string, AttendanceCounts> = {};
  for (const r of rows) {
    (byStudent[r.studentId] ??= {})[r.status] = r._count._all;
  }

  const result: Record<string, { rate: number | null; absent: number; denominator: number }> = {};
  for (const [studentId, counts] of Object.entries(byStudent)) {
    const { rate, total, absent } = computeAttendanceRate(counts);
    result[studentId] = {
      rate,
      absent,
      denominator: total,
    };
  }
  return result;
}

/**
 * Résumé d'assiduité d'un étudiant (fusion owner attendance) : taux hors PENDING
 * (D4 / policy), total absences, dernières absences. Composition de domaine
 * légitime (fusion counts + historique + logique du taux), pas un wrapper.
 */
export async function getStudentAttendanceSummary(
  studentId: string,
  orgId: string,
) {
  const [counts, attendances] = await Promise.all([
    getStudentAttendanceStatusCounts(studentId, orgId),
    getStudentAttendances(studentId, orgId, { completedOnly: true }),
  ]);

  const { rate, absent } = computeAttendanceRate(counts);

  return {
    rate,
    absent,
    recentAbsences: attendances.filter((a) => a.status === "ABSENT").slice(0, 5),
  };
}

import { Prisma } from "@/generated/prisma/client";
import { activeEnrollmentWhere, activeGroupMemberWhere } from "./filter";

/**
 * Étudiants attendus à un schedule (identités, pour créer des Attendance).
 *  - groupId présent ? membres du groupe (via StudentGroup ? enrollment)
 *  - groupId absent  ? tous les inscrits actifs de la classe
 * Filtre soft-delete : enrollment ET student actifs.
 * `tx` propagé pour rester dans le contexte transactionnel de la clôture.
 */
export async function getExpectedAttendees(
  scheduleId: string,
  tx: Prisma.TransactionClient = prisma,
) {
  const schedule = await tx.schedule.findUnique({
    where: { id: scheduleId },
    select: { classId: true, groupId: true },
  });

  if (!schedule) throw new AppError({ message: "Schedule introuvable.", code: ERROR_CODES.NOT_FOUND });

  // Cas groupe
  if (schedule.groupId) {
    const members = await tx.studentGroup.findMany({
      where: { groupId: schedule.groupId, ...activeGroupMemberWhere },
      select: {
        enrollment: {
          select: {
            id: true,
            studentId: true,
            student: { select: { userId: true } },
          },
        },
      },
    });
    return members.map((m) => ({
      studentId: m.enrollment.studentId,
      enrollmentId: m.enrollment.id,
      userId: m.enrollment.student.userId,
    }));
  }

  // Cas classe
  const enrollments = await tx.studentEnrollment.findMany({
    where: { classId: schedule.classId, ...activeEnrollmentWhere },
    select: {
      id: true,
      studentId: true,
      student: { select: { userId: true } },
    },
  });
  return enrollments.map((e) => ({
    studentId: e.studentId,
    enrollmentId: e.id,
    userId: e.student.userId,
  }));
}

/**
 * La séance du prof et tous ses attendus, avec leur présence actuelle (null = pas scanné)
 * et le motif de la permission acceptée. Sert l'écran de fin de cours. Retourne null si la séance n'est pas celle du prof.
 */
export async function getScheduleClosingRoster(
  scheduleId: string,
  { orgId, teacherId }: { orgId: string; teacherId: string },
) {
  const owned = await prisma.schedule.findFirst({
    where: { id: scheduleId, orgId, teacherId },
    select: {
      startTime: true,
      endTime: true,
      course: { select: { name: true } },
      session: { select: { checkIn: true, endedAutomatically: true } },
      justifications: {
        where: { status: "APPROVED" },
        select: { studentId: true, reason: true },
      },
    },
  });
  if (!owned) return null;

  const expected = await getExpectedAttendees(scheduleId);
  const [students, attendances] = await Promise.all([
    prisma.student.findMany({
      where: { id: { in: expected.map((e) => e.studentId) } },
      select: {
        id: true,
        user: { select: { firstName: true, lastName: true, avatar_url: true } },
      },
    }),
    prisma.attendance.findMany({
      where: { scheduleId },
      select: { id: true, studentId: true, status: true, notes: true },
    }),
  ]);
  const attendanceByStudent = new Map(attendances.map((a) => [a.studentId, a]));

  const reasonByStudent = new Map(owned.justifications.map((j) => [j.studentId, j.reason]));
  const schedule = {
    courseName: owned.course.name,
    startTime: owned.startTime,
    endTime: owned.endTime,
    checkIn: owned.session?.checkIn ?? null,
    endedAutomatically: owned.session?.endedAutomatically ?? false,
  };

  const roster = students.map(({ id, user }) => {
    const attendance = attendanceByStudent.get(id);
    return {
      studentId: id,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatar_url,
      attendanceId: attendance?.id ?? null,
      status: attendance?.status ?? null,
      note: attendance?.notes ?? "",
      permissionReason: reasonByStudent.get(id) ?? null,
    };
  });

  return { schedule, students: roster };
}

/**
 * Présences validées d'un étudiant aux séances d'un enseignant dans une classe,
 * de la plus récente à la plus ancienne.
 * Une absence justifiée porte le statut `EXCUSED`.
 * Volume borné (un étudiant, un enseignant, une classe) : pas de pagination.
 */
export async function getTeacherStudentAttendance(
  params: GetTeacherStudentAttendanceOutput & { orgId: string; teacherId: string },
) {
  const { studentId, classId, orgId, teacherId } = params;
  return prisma.attendance.findMany({
    where: {
      orgId,
      studentId,
      schedule: { orgId, classId, teacherId, ...completedScheduleWhere },
    },
    select: {
      id: true,
      status: true,
      schedule: {
        select: {
          courseId: true,
          startTime: true,
        },
      },
    },
    orderBy: { schedule: { startTime: "desc" } },
  });
}
