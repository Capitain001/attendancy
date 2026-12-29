// src/services/student/database/student.analytics.ts
import { prisma } from '@/lib/prisma'
import { cacheTag, cacheLife } from 'next/cache'
import { CACHE } from '@/cache/server/key';;
import {
  computeAttendanceRate,
  getStudentAttendanceStatusCounts,
} from '@/services/attendance/server'
import { getStudentScores } from '@/services/grade/server'

// Comptage léger : total d'étudiants actifs d'une org, filtrable par classe
// (via l'inscription active — pas de FK directe Student → Class).
export async function getStudentsStats(orgId: string, classId?: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId, classId))
  cacheLife('seconds')

  const count = await prisma.student.count({
    where: {
      orgId,
      deletedAt: null,
      ...(classId && {
        studentEnrollments: {
          some: { classId, endedAt: null },
        },
      }),
    },
  })

  return { count }
}

/** Stats assiduité + notes étudiant. */
export async function getStudentStats(params: {
  studentId: string; orgId: string; classId: string; groupIds: string[];
}) {
  const now = new Date()
  const start = new Date(now); start.setHours(0, 0, 0, 0)
  const end   = new Date(now); end.setHours(23, 59, 59, 999)

  const groupOr = [
    { groupId: null },
    ...(params.groupIds.length > 0 ? [{ groupId: { in: params.groupIds } }] : []),
  ]

  const [globalCounts, todayCounts, coursesCount, todaySchedules, grades] = await Promise.all([
    getStudentAttendanceStatusCounts(params.studentId, params.orgId, {
      classId: params.classId,
      groupIds: params.groupIds,
    }),
    getStudentAttendanceStatusCounts(params.studentId, params.orgId, {
      classId: params.classId,
      groupIds: params.groupIds,
      range: { start, end },
    }),
    prisma.courseTeacher.count({
      where: { course: { classId: params.classId, orgId: params.orgId, deletedAt: null } },
    }),
    prisma.schedule.findMany({
      where: {
        classId: params.classId, orgId: params.orgId, deletedAt: null,
        startTime: { gte: start, lte: end },
        OR: groupOr,
      },
      select: { status: true, startTime: true, endTime: true },
    }),
    getStudentScores(params.studentId, params.classId, params.orgId),
  ])

  let totalScore = 0
  let totalMaxScore = 0
  for (const g of grades) {
    if (g.score === null) continue
    totalScore += g.score
    totalMaxScore += g.evaluation.maxScore
  }

  // Bloc « ta journée » — CANCELED exclu (pas de séance fantôme, D22).
  const activeToday = todaySchedules.filter((s) => s.status !== 'CANCELED')
  const doneToday = activeToday.filter((s) => s.status === 'COMPLETED')
  const minutesOf = (list: typeof activeToday) =>
    Math.round(list.reduce((acc, s) => acc + (s.endTime.getTime() - s.startTime.getTime()) / 60000, 0))

  return {
    attendance: {
      global: computeAttendanceRate(globalCounts),
      today: computeAttendanceRate(todayCounts),
    },
    totalCourses:     coursesCount,
    todayCount:       todaySchedules.length,
    averageGrade:     totalMaxScore > 0 ? Math.round((totalScore / totalMaxScore) * 100 * 100) / 100 : 0,
    totalEvaluations: grades.length,
    today: {
      doneSessions:  doneToday.length,
      totalSessions: activeToday.length,
      doneMinutes:   minutesOf(doneToday),
      totalMinutes:  minutesOf(activeToday),
    },
  }
}
