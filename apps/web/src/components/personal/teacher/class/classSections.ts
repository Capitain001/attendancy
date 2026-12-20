// src/components/personal/teacher/class/classSections.ts
import type { ClassType } from "@/generated/prisma/browser";

// Ordre d'affichage des types de classe. `satisfies` garantit que chaque entrée
// est un ClassType valide : une faute de frappe ici ne compile pas.
// Pas de "use client" : importable par la page (RSC) comme par les écrans clients.
export const CLASS_SECTIONS = [
  { type: "COHORT", title: "Cohortes", addLabel: "Ajouter une cohorte" },
  { type: "THEMATIC", title: "Thématiques", addLabel: "Ajouter une classe thématique" },
] as const satisfies readonly { type: ClassType; title: string; addLabel: string }[];
