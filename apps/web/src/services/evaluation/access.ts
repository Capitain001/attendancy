// src/services/evaluation/access.ts
// Qui peut lire et saisir les évaluations d'un cours. Module serveur interne,
// jamais exporté par le barrel.
import { authAccess, getAuthorization } from "@/services/auth";
import { isCourseInOrg, isCourseTermLocked } from "@/services/course/server";
import { isCourseTeacher } from "@/services/course-teacher/server";

/** Étudiants et parents n'ont accès à aucune action de ce service. */
export const authEvaluationAccess = () =>
  authAccess({ requiredRole: ["TEACHER", "DIRECTION", "ADMIN"] });

type EvaluationUser = Extract<
  Awaited<ReturnType<typeof authEvaluationAccess>>,
  { data: object }
>["data"]["user"];

/** Direction et admin : tout cours de l'org. Enseignant : ses cours seulement. */
export async function canAccessCourse(user: EvaluationUser, courseId: string, orgId: string) {
  if (!getAuthorization(user, ["DIRECTION", "ADMIN"]).error) {
    return isCourseInOrg(courseId, orgId);
  }
  const teacherId = user.organization?.teacherId;
  return teacherId ? isCourseTeacher(courseId, teacherId, orgId) : false;
}

/** Motif de refus d'une écriture sur ce cours, ou null si elle est permise. */
export async function getCourseWriteError(user: EvaluationUser, courseId: string, orgId: string) {
  if (!(await canAccessCourse(user, courseId, orgId))) return "Vous n'avez pas accès à ce cours.";
  if (await isCourseTermLocked(courseId, orgId)) {
    return "Semestre clôturé : les évaluations ne sont plus modifiables.";
  }
  return null;
}
