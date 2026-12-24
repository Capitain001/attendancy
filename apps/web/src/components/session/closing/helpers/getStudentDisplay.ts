// src/components/session/closing/helpers/getStudentDisplay.ts
import { getFullName } from "@/lib/utils";

/** Nom affiché et initiales (repli quand l'étudiant n'a pas de photo). */
export function getStudentDisplay({ firstName, lastName }: { firstName: string | null; lastName: string | null }) {
  const name = getFullName(firstName, lastName) || "Étudiant sans nom";
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
  return { name, initials };
}
