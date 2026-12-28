# Service attendance

Rôle : Gestion du domaine `attendance`.

## Fichiers
- `index.ts` : Barrel export (actions + types)
- `actions/` : Actions serveur ("use server")
- `database/` : Accès Prisma (interne au service)
- `types.ts` : DTOs du service
- `validation.ts` : Schémas Valibot

## Invariants
- `orgId` extrait du token serveur uniquement
- Multi-tenant strict : requêtes Prisma scopées par `orgId`
- Prisma et `database/` internes au service

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/analytics.ts` | Fichier interne |
| `actions/attendance.mutations.ts` | Écritures serveur (Validation + AuthGuard) |
| `actions/attendance.queries.ts` | Lectures serveur exposées au frontend |
| `actions/index.ts` | Barrel exports des actions |
| `server.ts` | Point d'entrée serveur cross-service pour les calculs et lectures autorisés |
| `cache.ts` | <SERVICE>_GRAPH : événement → tags à invalider |
| `database/analytics.ts` | Fichier interne |
| `database/attendance.mutations.ts` | Requêtes Prisma (tryConstraint + invalidateEvent) |
| `database/attendance.queries.ts` | Requêtes Prisma (lectures avec cache) |
| `database/filter.ts` | Fichier interne |
| `database/index.ts` | Barrel interne (non exporté) |
| `generated.types.ts` | Types générés automatiquement (DTOs de lecture) |
| `index.ts` | Point d'entrée du service (export actions + types) |
| `policy.ts` | Statuts et calculs partagés du taux de présence |
| `types.ts` | DTOs et types du domaine |
| `utils.ts` | Transformations pures (clôture, fiche enseignant) |
| `validation.ts` | Schémas Valibot |

Les calculs de taux ne comptent que les schedules non supprimés dont la session est clôturée.
Les consommateurs serveur externes passent par `server.ts`, jamais par `database/`.

## Fin de cours (clôture)

Écran `teacher/closing/[scheduleId]` (`components/session/closing/`) : annonce de fin → liste des scans → absents et excusés (s’il y en a) → `completeSessionAction` → récapitulatif. Aucune sortie ni retour.
`SessionClosingView` est la vue sans serveur (page `app/test/closing`), `SessionClosingScreen` la branche.
Règles de clôture : `planClosingStatuses` (`utils.ts`). Retraits gardés sur l’appareil par utilisateur et séance (`lib/attendance/excluded-store.ts`).

## Clôture automatique

- `closeOverdueSessions` (service session) clôture la séance sans toucher aux présences.
- `Session.attendanceValidatedAt = null` : « à valider ». Exclue des taux (`completedScheduleWhere`).
- Seul `finalizeSession` (prof) fige les présences.

## Présence d'un étudiant (fiche enseignant)

- `getTeacherStudentAttendanceAction` (via `getTeacherStudentAttendance`) renvoie les lignes brutes : rôle `TEACHER`, enseignant déduit du token, séances validées.
- Les cours viennent de `getTeacherCoursesAction({ classId })` (service `course-teacher`), partagés par les sections de la fiche. Aucune dépendance entre les deux actions.
- `buildTeacherStudentAttendance` (pur, `utils.ts`) filtre par cours et calcule compteurs, taux, signaux et dernières séances.

## Présences d'une séance

- `getScheduleAttendancesAction` : filtrée par `orgId` ; un enseignant ne lit que ses séances, la direction toute l'organisation. Séance hors périmètre : liste vide.
