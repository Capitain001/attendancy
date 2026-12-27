// src/services/attendance/database/filter.ts
// (ou un emplacement neutre partagé si schedule/session le consomment aussi)
import type { Prisma } from "@/generated/prisma/client";

/** Séances effectives pour les calculs de taux : présences validées, non supprimées. */
export const completedScheduleWhere = {
  deletedAt: null,
  // Clôturée ≠ validée : avant validation, aucune absence ne doit en être déduite
  session: { is: { status: "COMPLETED", attendanceValidatedAt: { not: null } } },
} satisfies Prisma.ScheduleWhereInput;

/** Filtre "inscrit actif" : student non soft-deleted. */
export const activeEnrollmentWhere = {
  student: { deletedAt: null },
} satisfies Prisma.StudentEnrollmentWhereInput;

/** Filtre "membre de groupe actif"  compose la règle ci-dessus. */
export const activeGroupMemberWhere = {
  enrollment: activeEnrollmentWhere,
} satisfies Prisma.StudentGroupWhereInput;
