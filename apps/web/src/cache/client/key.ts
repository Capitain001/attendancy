// src/cache/client/key.ts
// Registre métier des clés de cache React Query. Ce fichier ne contient QUE
// le vocabulaire applicatif (quelles entités, quelles variantes) — le
// mécanisme (entityKeys, subKey, durées, presets) vit dans ./engine.
import { entityKeys, subKey } from "./engine";
import type { InvitationStatus } from "@/types/invitation";

export const CACHE_KEYS = {
  ATTENDANCES: {
    BY_SCHEDULE: subKey("attendances", "by-schedule"),
    TEACHER_STUDENT: subKey("attendances", "teacher-student"),
  },
  EVALUATIONS: {
    ALL: ["evaluations"] as const,
    BY_COURSE: subKey("evaluations", "by-course"),
    DETAIL: subKey("evaluations", "detail"),
    TEACHER_STUDENT: subKey("evaluations", "teacher-student"),
  },
  NOTES: {
    BY_STUDENT: subKey("notes", "by-student"),
  },
  SCHEDULES: {
    PLANNING: (filters: Record<string, unknown>) => ["schedules", "planning", filters] as const,
    DAYS: (month: string, filters?: Record<string, unknown>) =>
      filters ? (["schedules", "days", month, filters] as const) : (["schedules", "days", month] as const),
    NEXT: (teacherId: string) => ["schedules", "next", teacherId] as const,
    BY_TEACHER: {
      BY_DAY: ({ teacherId, dayKey }: { teacherId?: string; dayKey?: string } = {}) =>
        ["schedules", "by-teacher", teacherId ?? "me", dayKey ?? "today"] as const,
    },
    TEACHER_DAY: ({ teacherId, dayKey }: { teacherId: string; dayKey: string }) =>
      ["schedules", "teacher-day", teacherId, dayKey] as const,
    STUDENT_MONTH: ({
      classId,
      groupIdsKey,
      monthKey,
    }: {
      classId: string;
      groupIdsKey: string;
      monthKey: string;
    }) => ["schedules", "student-month", classId, groupIdsKey, monthKey] as const,
  },

  PLANNING: {
    RESOURCES_ALL: ["planning", "resources"] as const,
    RESOURCES: (classId: string) => ["planning", "resources", classId] as const,
  },

  COURSES: {
    TEACHER_CLASS: subKey("courses", "teacher-class"),
  },

  SESSIONS: {
    ACTIVE: ["sessions", "active"] as const,
  },
  FUNCTIONS: {
    MAIN_WITH_USERS: ["functions", "main-with-users"] as const,
    ALL: ["functions", "all"] as const,
  },
  NOTIFICATIONS: {
    ALL: ["notifications"] as const,
  },
  INBOX: {
    ALL: ["inbox"] as const,
    FILTER: (filter: string) => ["inbox", "list", filter] as const,
    UNREAD_COUNT: ["inbox", "unread-count"] as const,
  },
  CLASS_ACCESS: {
    BY_CLASS: subKey("class-access", "by-class"),
  },
  CLASS_REQUESTS: {
    BY_CLASS: subKey("class-requests", "by-class"),
  },
  INVITATIONS: {
    ALL: ["invitations", "all"] as const,
    BY_CLASS: (classId: string, statuses?: readonly InvitationStatus[]) =>
      statuses?.length
        ? ([
          "invitations",
          "by-class",
          classId,
          [...statuses].sort().join(","),
        ] as const)
        : (["invitations", "by-class", classId] as const),
    STATS: ["invitations", "stats"] as const,
  },
  PROGRAMS: {
    BY_ID: (programId: string) => ["programs", programId] as const,
    ALL: ["programs", "all"] as const,
  },
  GROUPS: {
    BY_CLASS: (classId: string) => ["groups", "by-class", classId] as const,
    ELIGIBLE: (classId: string, groupId: string) => ["groups", "eligible", classId, groupId] as const,
  },

  TEACHER_UNAVAILABILITY: {
    BY_TEACHER: ({ teacherId, orgId }: { teacherId: string; orgId: string }) =>
      ["teacher-unavailability", "by-teacher", teacherId, orgId] as const,
  },

  STUDENTS: entityKeys("students"), // ALL → ["students"], byId(id) → ["students", id]
  STUDENT_ENROLLMENTS: {
    BY_CLASS: subKey("student-enrollments", "by-class"), // (classId) → ["student-enrollments", "by-class", classId]
  },
  MESSAGES: {
  ALL: ["messages"] as const,
  BY_CHANNEL: (channelId: string) => ["messages", "by-channel", channelId] as const,
},
} as const;

export type CacheKeys = typeof CACHE_KEYS;

// Ré-exports pratiques pour les call sites qui n'ont besoin que du registre.
export { CACHE_TIME, QUERY_PRESETS } from "./engine";
