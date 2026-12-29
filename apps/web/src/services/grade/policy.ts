// src/services/grade/policy.ts
// Règles propres à la note. Pur (aucun appel).
import type { GradeValue } from "@/services/evaluation/policy";

// ─── Trace ──────────────────────────────────────────────────────────────────

/** Notes et dispenses réellement modifiées, avec l'ancienne et la nouvelle valeur. */
export function getGradeChanges(
  previous: readonly (GradeValue & { enrollmentId: string })[],
  next: readonly (GradeValue & { enrollmentId: string })[],
) {
  const before = new Map(previous.map((g) => [g.enrollmentId, g]));

  return next.flatMap(({ enrollmentId, score, isExcused }) => {
    const old = before.get(enrollmentId);
    if ((old?.score ?? null) === score && (old?.isExcused ?? false) === isExcused) return [];
    return [
      {
        enrollmentId,
        before: old ? { score: old.score, isExcused: old.isExcused } : null,
        after: { score, isExcused },
      },
    ];
  });
}
