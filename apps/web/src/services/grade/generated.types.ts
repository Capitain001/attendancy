// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts grade
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { upsertGrades, deleteEvaluationGrades, getStudentScores, getHighestScore } from './database'

export type UpsertGradesDto = Awaited<ReturnType<typeof upsertGrades>>
export type DeleteEvaluationGradesDto = Awaited<ReturnType<typeof deleteEvaluationGrades>>
export type GetStudentScoresDto = Awaited<ReturnType<typeof getStudentScores>>
export type GetHighestScoreDto = Awaited<ReturnType<typeof getHighestScore>>
