# Service : teacher

Gère les profils enseignants dans l'organisation — `Teacher`.

## Particularité

Teacher n'a PAS de mutation "create" dans ce service — les profils sont créés via
le flux invite/onboarding (`invite/` service). Ce service ne porte que des lectures.
Un enseignant n'est rattaché à aucun département : ses filières se déduisent de ses cours.

## Fichiers

| Fichier | Rôle |
|---------|------|
| `database/teacher.queries.ts` | `getTeachers(orgId)`, `getTeacher(teacherId, orgId)`, `getTeacherStats(teacherId, orgId)`, `getTeacherOrganizationStats(orgId)` |
| `actions/teacher.queries.ts` | `getTeachersAction()`, `getTeacherAction(teacherId)`, `getTeacherStatsAction(teacherId)`, `getTeacherOrganizationStatsAction()` |

## Invariants

- `@@unique([userId, orgId])` — un userId ne peut être Teacher qu'une fois par org
- Lectures : tous membres (no getAuthorization dans query actions)
- `ponctualite` calculé depuis `Session.isLate` (trigger DB `teacher_check_in`) — pas de recalcul manuel
- `Session` n'a pas de `deletedAt` — pas de filtre sur ce champ dans les queries session

## Points d'extension (⚠)

- `deactivateTeacherAction` : `deletedAt: new Date()` + invalider cache
- `getTeacherCoursesAction(teacherId)` — charges et cours assignés

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/index.ts` | Barrel exports des actions |
| `actions/teacher.analytics.ts` | Fonctions liées aux statistiques |
| `actions/teacher.queries.ts` | Lectures serveur exposées au frontend |
| `constants.ts` | Constantes du domaine |
| `database/index.ts` | Barrel interne (non exporté) |
| `database/teacher.analytics.ts` | Fonctions liées aux statistiques |
| `database/teacher.queries.ts` | Requêtes Prisma (lectures avec cache) |
| `generated.types.ts` | Types générés automatiquement (DTOs de lecture) |
| `index.ts` | Point d'entrée du service (export actions + types) |
| `types.ts` | DTOs et types du domaine |
