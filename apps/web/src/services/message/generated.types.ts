// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts message
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { getBridgeMessages, createMessage, updateMessage, removeMessage, toMessageDto, getMessages, getOlderMessages, getMessageForNotification, createRelayedMessage, checkSignature } from './database'

export type GetBridgeMessagesDto = Awaited<ReturnType<typeof getBridgeMessages>>
export type CreateMessageDto = Awaited<ReturnType<typeof createMessage>>
export type UpdateMessageDto = Awaited<ReturnType<typeof updateMessage>>
export type RemoveMessageDto = Awaited<ReturnType<typeof removeMessage>>
export type ToMessageDtoDto = Awaited<ReturnType<typeof toMessageDto>>
export type GetMessagesDto = Awaited<ReturnType<typeof getMessages>>
export type GetOlderMessagesDto = Awaited<ReturnType<typeof getOlderMessages>>
export type GetMessageForNotificationDto = Awaited<ReturnType<typeof getMessageForNotification>>
export type CreateRelayedMessageDto = Awaited<ReturnType<typeof createRelayedMessage>>
export type CheckSignatureDto = Awaited<ReturnType<typeof checkSignature>>
