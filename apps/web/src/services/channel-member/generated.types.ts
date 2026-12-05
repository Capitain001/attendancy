// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts channel-member
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { updateChannelMuteByUser, isChannelMember, getChannelMember, getChannelMemberIds, getChannelRecipients, getChannelMuteByUser } from './database'

export type UpdateChannelMuteByUserDto = Awaited<ReturnType<typeof updateChannelMuteByUser>>
export type IsChannelMemberDto = Awaited<ReturnType<typeof isChannelMember>>
export type GetChannelMemberDto = Awaited<ReturnType<typeof getChannelMember>>
export type GetChannelMemberIdsDto = Awaited<ReturnType<typeof getChannelMemberIds>>
export type GetChannelRecipientsDto = Awaited<ReturnType<typeof getChannelRecipients>>
export type GetChannelMuteByUserDto = Awaited<ReturnType<typeof getChannelMuteByUser>>
