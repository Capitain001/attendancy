# features/personal/services/course

## Rôle
Création et modification d'un cours dans l'espace personnel d'un prof.

- **Création** : le prof ne fournit que `{ classId, name }` : la chaîne institutionnelle
  (UE `PERSONNEL` → matière du même nom → cours → prof responsable) est créée en silence,
  dans UNE transaction. Un groupe lié au cours (`Group.courseId`) n'est créé que si
  l'appelant passe `withGroup: true`.
- **Modification de l'identité** : `{ courseId, data }` avec `name`, `description`, `credits`,
  `durationTotal` (heures). Champs directs de `Course` uniquement : la matière (`UECourse`)
  n'est jamais touchée (elle est partagée par nom entre classes).

## Fichiers
| Fichier | Rôle |
|---|---|
| `database/course.mutations.ts` | `createPersonalCourse` (orchestrateur) + briques `*Tx` locales non exportées ; `updatePersonalCourse` |
| `database/course.queries.ts` | `getPersonalCourses` |
| `database/index.ts` | `export *` — interne au service |
| `server.ts` | entrée server-only (`import 'server-only'`, `export * from './database'`) |
| `validation.ts` | `createPersonalCourseSchema`, `getPersonalCoursesSchema`, `updatePersonalCourseDataSchema` + `updatePersonalCourseSchema` (via `validateWithId`) |
| `types.ts` / `generated.types.ts` | `CreatePersonalCourseData`, `UpdatePersonalCourseData`, DTOs de lecture ; unité de `durationTotal` (heures) documentée dans `types.ts` |
| `actions/course.mutations.ts` | `createPersonalCourseAction`, `updatePersonalCourseAction` ("use server") |
| `actions/course.queries.ts` | `getPersonalCoursesAction` |
| `form.ts` | versions FormData : `createPersonalCourseFormAction` (avec redirection), `updatePersonalCourseFormAction(courseId, formData)` (sans redirection : la page compose) |

## Invariants
- `createPersonalCourse` ne décide d'aucune règle métier : le groupe n'existe que sur `withGroup`,
  elle ne lit jamais le type de classe et ne peuple jamais le groupe (membres → `setGroupStudents`).
- Lectures (`findOrgClass`) AVANT la transaction ; la tx ne contient que des écritures.
- UECourse : unicité PARTIELLE (`uecourse_active_name_unique_idx`) → `findFirst` parmi les actives
  puis `create`, jamais d'upsert. `order` n'est jamais fourni (trigger `fn_uecourse_insert_order`).
- Doublon (classId, ueCourseId) actif → P2002 `course_active_unique_idx`, mappé par `tryConstraint`.
- `orgId` vient du token (`authAccess`), jamais du body.
- Invalidation APRÈS commit : `UE_CREATED`, `UE_COURSE_CREATED`, `COURSE_CREATED`, `GROUP_CREATED` (si groupe) ;
  `COURSE_UPDATED` après un update.
- Update : id + data validés dans un seul `v.safeParse` (`validateWithId`) ; `where` scopé par
  `orgId` + `deletedAt: null` (P2025 si introuvable / autre org / supprimé).
- Update : le schéma garde des nombres stricts (`v.number`) ; la conversion chaîne → nombre
  (champ vide → NaN, refusé) vit dans `form.ts`. `description` vidée → `null`.

## Points d'extension / à surveiller
- `teacherId` est extrait de la session serveur (`authAccess`), jamais accepté depuis le client.
- ⚠ Événements `UE_CREATED` / `UE_COURSE_CREATED` : doivent exister dans les graphes des services `ue` / `ueCourse`.
- ⚠ Peuplement du groupe (inscrits) : volontairement hors de ce service.
- ⚠ Renommer un cours ne renomme pas sa matière : recréer plus tard un cours portant l'ancien nom dans la
  même classe retrouve l'ancienne matière et échoue en doublon (P2002). Cas rare, accepté pour l'instant.
- ⚠ Garde-fous de l'update non faits : bornes de `credits` (min 0), plancher de `durationTotal`.
- Pas de `cache.ts` : aucun nouvel événement, les existants sont réutilisés.