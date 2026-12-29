// src/services/student/database/student.queries.ts
import { cacheTag, cacheLife } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { CACHE } from '@/cache/server/key';;
import { getActiveSessions } from '@/services/session/database/session.queries'
import {
  computeAttendanceRate,
  getStudentAttendanceStatusCounts,
  getUserAttendance,
} from '@/services/attendance/server'
import { getSchedules } from '@/services/schedule/database';

/** Profil étudiant courant — classId + groupIds pour filtrer les schedules. */
export async function getStudentProfile(studentId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId, studentId))
  cacheLife(CACHE.STUDENT.life)
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { studentId, endedAt: null, class: { programTrack: { orgId } } },
    orderBy: { createdAt: 'desc' },
    select: {
      classId: true,
      student: {
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true, email: true, avatar_url: true } },
        },
      },
      studentGroups: {
        where: { group: { deletedAt: null } },
        select: { groupId: true },
      },
    },
  })
  if (!enrollment) return null
  return {
    studentId,
    classId:  enrollment.classId,
    groupIds: enrollment.studentGroups.map(g => g.groupId),
    user:     enrollment.student.user,
  }
}

/** Schedules de la classe filtrés pour les groupes de l'étudiant. */
export function getStudentSchedules(
  groupIds: string[],
  params: { orgId: string; classId: string; rangeStart: Date; rangeEnd: Date },
) {
  return getSchedules({
    ...params,
    groupIds,
  })
}

/**
 * Séance active de l'étudiant (émargement). Non caché — temps réel.
 * Filtre groupe-sinon-classe (même règle que le planning). Compose sur session + attendance.
 */
export async function getStudentActiveSession(params: {
  studentId: string; orgId: string; classId: string; groupIds: string[];
}) {
  const { studentId, orgId, classId, groupIds } = params
  const active = await getActiveSessions(orgId)
  const groupSet = new Set(groupIds)

  const mine = active.find(
    (s) =>
      s.schedule.classId === classId &&
      (s.schedule.groupId === null || groupSet.has(s.schedule.groupId)),
  )
  if (!mine) return null

  const myAttendance = await getUserAttendance(studentId, mine.schedule.id, orgId)
  const t = mine.schedule.teacher?.user

  return {
    scheduleId: mine.schedule.id,
    course:     mine.schedule.course.name,
    room:       mine.schedule.room?.name ?? null,
    teacher:    t ? [t.firstName, t.lastName].filter(Boolean).join(' ') || null : null,
    startTime:  mine.schedule.startTime,
    endTime:    mine.schedule.endTime,
    myAttendance: myAttendance
      ? { status: myAttendance.status, recordedAt: myAttendance.recordedAt }
      : null,
  }
}

/**
 * Détail d'une séance pour le dialog planning étudiant (lecture seule).
 * Séance (scopée classe/groupe) + ma présence + taux perso sur le cours + déroulé.
 */
export async function getStudentSessionDetail(params: {
  studentId: string; scheduleId: string; orgId: string; classId: string; groupIds: string[];
}) {
  const { studentId, scheduleId, orgId, classId, groupIds } = params

  const schedule = await prisma.schedule.findFirst({
    where: {
      id: scheduleId, orgId, classId, deletedAt: null,
      OR: [{ groupId: null }, { groupId: { in: groupIds } }],
    },
    select: {
      id: true, courseId: true, startTime: true, endTime: true, status: true,
      confirmed: true, notes: true,
      course:  { select: { name: true, credits: true } },
      room:    { select: { name: true } },
      teacher: { select: { user: { select: { firstName: true, lastName: true, avatar_url: true } } } },
      session: { select: { isLate: true, status: true, checkIn: true, checkOut: true } },
    },
  })
  if (!schedule) return null

  const [myAttendance, courseRows] = await Promise.all([
    getUserAttendance(studentId, scheduleId, orgId),
    getStudentAttendanceStatusCounts(studentId, orgId, {
      classId,
      courseId: schedule.courseId,
      groupIds,
    }),
  ])

  const courseRate = computeAttendanceRate(courseRows).rate

  const t = schedule.teacher?.user ?? null
  return {
    schedule: {
      id: schedule.id,
      courseName: schedule.course.name,
      credits: schedule.course.credits,
      roomName: schedule.room?.name ?? null,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      status: schedule.status,
      confirmed: schedule.confirmed,
      notes: schedule.notes,
      teacher: t
        ? { firstName: t.firstName, lastName: t.lastName, avatarUrl: t.avatar_url }
        : null,
    },
    myAttendance: myAttendance
      ? { status: myAttendance.status, notes: myAttendance.notes }
      : null,
    session: schedule.session,
    courseRate,
  }
}

/** Profil d'un étudiant par son ID — vue Direction (accès à n'importe quel étudiant de l'org). */
export async function getStudentByIdForDirection(studentId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId, studentId))
  cacheLife(CACHE.STUDENT.life)
  const enrollment = await prisma.studentEnrollment.findFirst({
    where: { studentId, endedAt: null, class: { programTrack: { orgId } } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      classId: true,
      createdAt: true,
      class: { select: { id: true, name: true } },
      studentGroups: {
        where: { group: { deletedAt: null } },
        select: { group: { select: { id: true, name: true } } },
      },
      student: {
        select: {
          id: true,
          user: {
            select: {
              firstName: true, lastName: true, email: true, avatar_url: true,
              sex: true, phone: true, dateOfBirth: true, status: true,
            },
          },
        },
      },
    },
  })
  if (!enrollment) return null
  return {
    studentId,
    classId:    enrollment.classId,
    enrolledAt: enrollment.createdAt,
    class:      enrollment.class,
    groups:     enrollment.studentGroups.map(sg => sg.group),
    user:       enrollment.student.user,
  }
}

/** Liste des parents d'une org avec leurs liens étudiants. */
export async function getParentsForDirection(orgId: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId))
  cacheLife(CACHE.STUDENT.life)
  return prisma.parentRelation.findMany({
    where: { orgId },
    select: {
      id: true,
      relation: true,
      parent: {
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true, email: true, avatar_url: true } },
        },
      },
      student: {
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
    orderBy: [
      { parent: { user: { lastName: 'asc' } } },
      { parent: { user: { firstName: 'asc' } } },
    ],
  })
}

export async function getEnrolledStudents(classId: string, orgId: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId, classId))
  cacheLife(CACHE.STUDENT.life)
  return prisma.studentEnrollment.findMany({
    where: {
      classId,
      endedAt: null,
      class: { programTrack: { orgId } },
      student: { deletedAt: null },
    },
    select: {
      id: true,
      studentId: true,
      studentGroups: {
        where: { group: { deletedAt: null } },
        select: {
          id: true,
          group: { select: { id: true, name: true } },
        },
      },
      createdAt: true,
      student: {
        select: {
          id: true,
          user: {
            select: {
              id: true,
              firstName: true, lastName: true, email: true, avatar_url: true,
              sex: true, phone: true, dateOfBirth: true, status: true,
            },
          },
        },
      },
    },
    orderBy: [
      { student: { user: { lastName: 'asc' } } },
      { student: { user: { firstName: 'asc' } } },
    ],
  })
}

/**
 * Annuaire étudiants pour la Direction (P-14/P-15).
 * Liste administrative scopée org. Inclut les étudiants désactivés.
 * Le statut vient de UserOrganization.status (scope org).
 */
export async function getDirectionStudents(orgId: string, classId?: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId))
  if (classId) {
    cacheTag(CACHE.STUDENT(orgId, classId))
  }
  cacheLife(CACHE.STUDENT.life)

  const rows = await prisma.student.findMany({
    where: {
      deletedAt: null,
      orgId,
      user: {
        deletedAt: null,
        userOrganizations: { some: { orgId, role: 'STUDENT' } },
      },
      ...(classId
        ? {
            studentEnrollments: {
              some: { classId, endedAt: null },
            },
          }
        : {}),
    },
    select: {
      id: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          avatar_url: true,
          sex: true,
          dateOfBirth: true,
          userOrganizations: {
            where: { orgId, role: 'STUDENT' },
            select: { status: true },
            take: 1,
          },
        },
      },
      _count: { select: { childrenRelations: true } },
      childrenRelations: {
        select: {
          relation: true,
          parent: {
            select: {
              id: true,
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                  phone: true,
                  email: true,
                },
              },
            },
          },
        },
      },
      studentEnrollments: {
        where: { endedAt: null, class: { programTrack: { orgId } } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          class: {
            select: {
              id: true,
              name: true,
              level: true,
              programTrack: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
    orderBy: [
      { user: { lastName: 'asc' } },
      { user: { firstName: 'asc' } },
    ],
  })

  return rows.map((r) => {
    const enrollment = r.studentEnrollments.at(0)?.class ?? null
    return {
      studentId: r.id,
      userId: r.user.id,
      firstName: r.user.firstName,
      lastName: r.user.lastName,
      email: r.user.email,
      phone: r.user.phone,
      avatarUrl: r.user.avatar_url,
      sex: r.user.sex,
      dateOfBirth: r.user.dateOfBirth,
      status: r.user.userOrganizations[0]?.status ?? 'ACTIVE',
      classId: enrollment?.id ?? null,
      className: enrollment?.name ?? null,
      level: enrollment?.level ?? null,
      programTrackId: enrollment?.programTrack.id ?? null,
      programTrackName: enrollment?.programTrack.name ?? null,
      parentCount: r._count.childrenRelations,
      parents: r.childrenRelations.map((cr) => ({
        parentId: cr.parent.id,
        firstName: cr.parent.user.firstName,
        lastName: cr.parent.user.lastName,
        phone: cr.parent.user.phone,
        email: cr.parent.user.email,
        relation: cr.relation,
      })),
    }
  })
}


export async function getStudents(orgId: string) {
  'use cache'
  cacheTag(CACHE.STUDENT(orgId))
  cacheLife('hours')

  return prisma.student.findMany({
    where: { orgId, deletedAt: null },
    select: {
      id: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          avatar_url: true,
        },
      },
    },
    orderBy: [{ user: { lastName: 'asc' } }, { user: { firstName: 'asc' } }],
  })
}

/** L'étudiant existe-t-il, non supprimé, dans cette organisation ? */
export async function isStudentInOrg(studentId: string, orgId: string) {
  const count = await prisma.student.count({
    where: { id: studentId, orgId, deletedAt: null },
  })
  return count > 0
}
