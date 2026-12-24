// src/components/session/closing/helpers/buildChangedNotes.ts

/** Notes réellement modifiées par le prof : seules celles-ci sont envoyées à la clôture. */
export function buildChangedNotes(
  students: { studentId: string; note: string }[],
  drafts: Readonly<Record<string, string>>,
): { studentId: string; note: string }[] {
  return students
    .filter(({ studentId, note }) => drafts[studentId] !== undefined && drafts[studentId] !== note)
    .map(({ studentId }) => ({ studentId, note: drafts[studentId] }));
}
