// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts parent-relation
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { ensureParentRelation } from './database'

export type EnsureParentRelationDto = Awaited<ReturnType<typeof ensureParentRelation>>
