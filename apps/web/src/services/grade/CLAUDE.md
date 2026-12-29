# Service `grade`

## Rôle
Propriétaire du modèle `Grade` : saisie des notes, lectures de notes seules.
Une note est rattachée à une évaluation (service `evaluation`) et à une inscription.

## Fichiers
- `database/grade.queries.ts` — `getStudentScores`, `getHighestScore`
- `database/grade.mutations.ts` — `upsertGrades`, `deleteEvaluationGrades` (primitive `tx`)
- `actions/grade.mutations.ts` — `upsertGradesAction`
- `policy.ts` — trace des changements ; `validation.ts` — schémas de saisie
- `cache.ts` — `GRADE_GRAPH` ; `server.ts` — entrée server-only

## Invariants
- L'accès en écriture est celui de l'évaluation (`@/services/evaluation/server`).
- `AuditLog.details.grades` garde l'ancienne et la nouvelle valeur (pas les commentaires).
- `deleteEvaluationGrades` s'appelle dans la transaction de suppression de l'évaluation.
