// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts class-access
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { openClassAccess, closeClassAccess, renewClassAccess, setClassAccessApproval, getClassAccess, getClassAccessByCode } from './database'

export type OpenClassAccessDto = Awaited<ReturnType<typeof openClassAccess>>
export type CloseClassAccessDto = Awaited<ReturnType<typeof closeClassAccess>>
export type RenewClassAccessDto = Awaited<ReturnType<typeof renewClassAccess>>
export type SetClassAccessApprovalDto = Awaited<ReturnType<typeof setClassAccessApproval>>
export type GetClassAccessDto = Awaited<ReturnType<typeof getClassAccess>>
export type GetClassAccessByCodeDto = Awaited<ReturnType<typeof getClassAccessByCode>>
