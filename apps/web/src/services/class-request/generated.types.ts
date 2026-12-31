// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts class-request
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { createClassRequest, decideClassRequest, getClassRequests } from './database'

export type CreateClassRequestDto = Awaited<ReturnType<typeof createClassRequest>>
export type DecideClassRequestDto = Awaited<ReturnType<typeof decideClassRequest>>
export type GetClassRequestsDto = Awaited<ReturnType<typeof getClassRequests>>
