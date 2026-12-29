// src/services/attendance/database/attendance.mutations.ts

import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from "@/lib/prisma";
import { AttendanceStatus, Prisma } from "@/generated/prisma/client";
import { getExpectedAttendees } from "./attendance.queries";
import { planClosingStatuses } from "../utils";

// --- create ---------------------------------------------
/**
 * Enregistre la présence d'un étudiant après validation du token.
 * Status initial : PENDING (en attente de confirmation du prof).
 * Idempotent : si déjà enregistré, retourne l'entrée existante.
 */
export async function recordAttendance(
  scheduleId: string,
  studentId: string,
  coords?: { lat: number; lng: number },
) {
  const schedule = await prisma.schedule.findUnique({
    where: { id: scheduleId },
    select: { orgId: true },
  });
  if (!schedule) throw new AppError({ message: "Schedule introuvable.", code: ERROR_CODES.NOT_FOUND });

  const enrollment = await prisma.studentEnrollment.findFirst({
    where: {
      studentId,
      class: { schedules: { some: { id: scheduleId } } },
    },
    select: { id: true },
  });

  if (!enrollment) throw new AppError({ message: "Enrollment introuvable.", code: ERROR_CODES.NOT_FOUND });

  const existing = await prisma.attendance.findUnique({
    where: { scheduleId_studentId: { scheduleId, studentId } },
    select: { id: true, status: true },
  });

  if (existing) return { id: existing.id, status: existing.status, alreadyRecorded: true };

  return prisma.attendance.create({
    data: {
      scheduleId,
      studentId,
      enrollmentId: enrollment.id,
      status: "PENDING",
      orgId: schedule.orgId,
    },
    select: { id: true, status: true },
  });
}


export async function createAttendance(
  scheduleId: string,
  studentId: string,
  enrollmentId: string,
  orgId: string,
  status: AttendanceStatus = "PENDING",
) {
  return prisma.attendance.create({
    data: {
      scheduleId,
      studentId,
      enrollmentId,
      orgId,
      status,
      recordedAt: new Date(),
    },
    select: { id: true, status: true },
  });
}

// --- confirm one ----------------------------------------

export async function confirmAttendance(
  attendanceId: string
) {
  const attendance = await prisma.attendance.findUnique({
    where: { id: attendanceId },
    select: { id: true, status: true, student: { select: { userId: true } } },
  });

  if (!attendance) {
    throw new AppError({ message: "Présence introuvable.", code: ERROR_CODES.NOT_FOUND });
  }

  // déjà confirmé : idempotent, pas de re-notification (D20)
  if (attendance.status === "PRESENT") {
    return {
      id: attendance.id,
      status: "PRESENT" as const,
      userId: attendance.student.userId,
      confirmed: false,
    };
  }

  const updated = await prisma.attendance.update({
    where: { id: attendanceId },
    data: { status: "PRESENT" },
    select: { id: true, status: true, student: { select: { userId: true } } },
  });

  return {
    id: updated.id,
    status: updated.status,
    userId: updated.student.userId,
    confirmed: true,
  };
}

// --- confirm all ----------------------------------------

export async function confirmAllAttendances(
  scheduleId: string
) {
  // les PENDING d'abord : on a besoin des userId pour notifier (D20)
  const pending = await prisma.attendance.findMany({
    where: { scheduleId, status: "PENDING" },
    select: { id: true, student: { select: { userId: true } } },
  });

  if (pending.length === 0) {
    return { confirmed: 0, userIds: [] as string[] };
  }

  await prisma.attendance.updateMany({
    where: { id: { in: pending.map((p) => p.id) } },
    data: { status: "PRESENT" },
  });

  return {
    confirmed: pending.length,
    userIds: pending.map((p) => p.student.userId),
  };
}


// --- markScheduleAbsences : clôture, présences figées ---------------------
/**
 * Fige les présences d'un schedule à la clôture (règles : planClosingStatuses) et
 * enregistre les notes du prof. Les inscrits attendus sans ligne sont créés.
 * Idempotent : rejouable sans doublon (@@unique[scheduleId, studentId] + skipDuplicates).
 * `tx` propagé : utilisable seule ou dans la transaction de completeSession.
 */
export async function markScheduleAbsences(
  scheduleId: string,
  tx: Prisma.TransactionClient = prisma,
  closing: {
    excludedIds?: readonly string[];
    presentStudentIds?: readonly string[];
    notes?: readonly { studentId: string; note: string }[];
  } = {},
) {
  const scheduleRecord = await (tx as typeof prisma).schedule.findUnique({
    where: { id: scheduleId },
    select: { orgId: true },
  });
  const orgId = scheduleRecord?.orgId ?? '';

  const existing = await tx.attendance.findMany({
    where: { scheduleId },
    select: {
      id: true,
      status: true,
      studentId: true,
      student: { select: { userId: true } },
    },
  });
  const expected = await getExpectedAttendees(scheduleId, tx);

  const { toPresent, toAbsent, toCreatePresent, toCreateAbsent } = planClosingStatuses({
    existing,
    expected,
    excludedIds: closing.excludedIds ?? [],
    presentStudentIds: closing.presentStudentIds ?? [],
  });

  for (const [rows, status] of [[toPresent, "PRESENT"], [toAbsent, "ABSENT"]] as const) {
    if (rows.length === 0) continue;
    await tx.attendance.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status },
    });
  }

  for (const [students, status] of [[toCreatePresent, "PRESENT"], [toCreateAbsent, "ABSENT"]] as const) {
    if (students.length === 0) continue;
    await tx.attendance.createMany({
      data: students.map((e) => ({
        scheduleId,
        studentId: e.studentId,
        enrollmentId: e.enrollmentId,
        orgId,
        status,
      })),
      skipDuplicates: true,
    });
  }

  // Après les créations : la ligne visée existe. Un étudiant étranger ne matche rien.
  for (const { studentId, note } of closing.notes ?? []) {
    await tx.attendance.updateMany({
      where: { scheduleId, studentId },
      data: { notes: note || null },
    });
  }

  return {
    presentUserIds: [...toPresent.map((a) => a.student.userId), ...toCreatePresent.map((e) => e.userId)],
    absentUserIds: [...toAbsent.map((a) => a.student.userId), ...toCreateAbsent.map((e) => e.userId)],
    // Excusés avant la séance : statut inchangé, mais l'étudiant en est informé
    excusedUserIds: existing.filter((a) => a.status === "EXCUSED").map((a) => a.student.userId),
    // studentId des absents : sert à notifier les PARENTS (gate org côté action).
    absentStudentIds: [...toAbsent, ...toCreateAbsent].map((x) => x.studentId),
    audience: expected.length,
  };
}
