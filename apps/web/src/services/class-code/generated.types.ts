// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts class-code
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { openClassCode, closeClassCode, renewClassCode, setClassCodeApproval, getClassCode, getClassCodeByCode } from './database'

export type OpenClassCodeDto = Awaited<ReturnType<typeof openClassCode>>
export type CloseClassCodeDto = Awaited<ReturnType<typeof closeClassCode>>
export type RenewClassCodeDto = Awaited<ReturnType<typeof renewClassCode>>
export type SetClassCodeApprovalDto = Awaited<ReturnType<typeof setClassCodeApproval>>
export type GetClassCodeDto = Awaited<ReturnType<typeof getClassCode>>
export type GetClassCodeByCodeDto = Awaited<ReturnType<typeof getClassCodeByCode>>
