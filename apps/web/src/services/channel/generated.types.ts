// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts channel
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { createChannel, updateChannel, removeChannel, getChannels, getChannel } from './database'

export type CreateChannelDto = Awaited<ReturnType<typeof createChannel>>
export type UpdateChannelDto = Awaited<ReturnType<typeof updateChannel>>
export type RemoveChannelDto = Awaited<ReturnType<typeof removeChannel>>
export type GetChannelsDto = Awaited<ReturnType<typeof getChannels>>
export type GetChannelDto = Awaited<ReturnType<typeof getChannel>>
