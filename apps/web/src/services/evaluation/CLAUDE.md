# Service `evaluation`

## Rôle
Gestion des évaluations de cours (`Evaluation`). Les notes appartiennent au service `grade`.

## Modèles Prisma
- `Evaluation` — événement d'évaluation (titre, type, coefficient, barème, date).
Régime de suppression : **hard delete** (`delete*`). La base refuse de supprimer une évaluation notée (`post-migrate/60_evaluation.sql`) : la suppression retire les notes puis l'évaluation, après confirmation du nombre exact (`confirmedGradeCount`), et les journalise.

## Fichiers
- `database/evaluation.queries.ts` — lectures Prisma (`"use cache"`) : `getCourseEvaluations`, `getEvaluationDetail`, `getEvaluation` ; `getTeacherStudentEvaluations` et `getTeacherEvaluations` (sans cache)
- `database/evaluation.mutations.ts` — écritures Prisma (`tryConstraint` + `invalidateEvent`) : `createEvaluation`, `updateEvaluation`, `deleteEvaluation`
- `cache.ts` — graphe d'invalidation (`EVALUATION_GRAPH`)
- `validation.ts` — schémas Valibot (`createEvaluationSchema`, `updateEvaluationSchema`)
- `actions/evaluation.queries.ts` — queries exposées au frontend (`getCourseEvaluationsAction`, `getEvaluationDetailAction`, `getEvaluationAction`, `getTeacherStudentEvaluationsAction`)
- `utils.ts` — calcul et mise en forme purs du suivi d'un étudiant (fiche enseignant)
- `actions/evaluation.mutations.ts` — mutations `"use server"` (`createEvaluationAction`, `updateEvaluationAction`, `deleteEvaluationAction`)
- `constants.ts`, `types.ts`, `generated.types.ts` — enums + DTOs inférés

## Contraintes
- Une évaluation appartient obligatoirement à une organisation et à un cours.
- L'unicité `[evaluationId, enrollmentId]` garantit une seule note par inscription par évaluation.

## Commandes

CMD des générateurs pour le service evaluation :
```bash
# index API
npx tsx scripts/generate/api/api.ts evaluation

# types
npx tsx scripts/generate/types/types.ts evaluation

# résumé
npx tsx scripts/generate/summary/summary.ts evaluation
```

## Règles métier (`policy.ts`)
- Moyenne pondérée par les coefficients, notes ramenées sur 20, par cours.
- Dispensé (`isExcused`) : note conservée mais ignorée. Sans note : à noter, exclu. Un 0 saisi compte.
- L'absence n'est pas stockée dans l'évaluation.
- Signal sous 10/20. Évaluation à venir sans note : masquée du suivi étudiant.
- Semestre clôturé : lecture seule dans l'espace enseignant (`isLocked`).
- Saisie : note vide ou entre 0 et le barème ; barème jamais sous une note saisie.

## Accès (`access.ts`)
- Toute écriture est refusée si le semestre du cours est clôturé (`Term.lockedAt`).
- Rôles `TEACHER`, `DIRECTION`, `ADMIN` ; un enseignant ne touche que les cours auxquels il est affecté.
- Les inscriptions notées doivent appartenir à l'organisation (pas forcément à la classe : rattrapage).
