// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts note
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { createNote, updateNote, removeNote, getResourceNotes } from './database'

export type CreateNoteDto = Awaited<ReturnType<typeof createNote>>
export type UpdateNoteDto = Awaited<ReturnType<typeof updateNote>>
export type RemoveNoteDto = Awaited<ReturnType<typeof removeNote>>
export type GetResourceNotesDto = Awaited<ReturnType<typeof getResourceNotes>>
