// src/lib/planning/last-selection.ts
// Dernière sélection du prof dans le planning : classe active + dernier cours choisi PAR classe.
// Persistée en localStorage (une entrée par prof) pour être restaurée à la prochaine ouverture.
// Client uniquement : sans effet côté serveur, et tolère un stockage indisponible (mode privé,
// quota, politique du navigateur) en retombant sur « aucune préférence ».

export type LastSelection = {
  /** Dernière classe active. */
  classId?: string;
  /** Dernier cours choisi, par classe (classId → courseId). */
  courseByClass: Record<string, string>;
};

// Le prof fait partie de la clé : deux comptes sur un même navigateur ne se mélangent pas.
const storageKey = (teacherId?: string) =>
  `attendancy:planning:last-selection:v1:${teacherId ?? "anonymous"}`;

const empty = (): LastSelection => ({ courseByClass: {} });

export function readLastSelection(teacherId?: string): LastSelection {
  if (typeof window === "undefined") return empty();
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey(teacherId)) ?? "null");
    if (!raw || typeof raw !== "object") return empty();

    const { classId, courseByClass } = raw as Partial<LastSelection>;
    const courses: Record<string, string> = {};
    if (courseByClass && typeof courseByClass === "object") {
      // Valeurs non textuelles ignorées : un contenu altéré ne doit jamais casser le planning.
      for (const [key, value] of Object.entries(courseByClass)) {
        if (typeof value === "string") courses[key] = value;
      }
    }
    return { classId: typeof classId === "string" ? classId : undefined, courseByClass: courses };
  } catch {
    return empty();
  }
}

function write(teacherId: string | undefined, next: LastSelection) {
  try {
    window.localStorage.setItem(storageKey(teacherId), JSON.stringify(next));
  } catch {
    // Stockage plein ou indisponible : la préférence est simplement perdue.
  }
}

export function rememberClass(teacherId: string | undefined, classId: string) {
  if (typeof window === "undefined") return;
  write(teacherId, { ...readLastSelection(teacherId), classId });
}

export function rememberCourse(teacherId: string | undefined, classId: string, courseId: string) {
  if (typeof window === "undefined" || !courseId) return;
  const current = readLastSelection(teacherId);
  write(teacherId, { ...current, courseByClass: { ...current.courseByClass, [classId]: courseId } });
}
