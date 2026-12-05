// src/services/message/types.ts
// generated.types.ts : auto-généré (npx tsx scripts/generate/types/types.ts message)
export * from './generated.types'

import type { Prisma } from '@/generated/prisma/client'

// `signature` : signature Ed25519 de l'auteur, vérifiée avant l'écriture (voir database/message.signature.ts)
export type CreateMessageData = Pick<Prisma.MessageUncheckedCreateInput, 'id' | 'content' | 'channelId' | 'parentId' | 'createdAt' | 'signature'>


export type UpdateMessageData = Pick<Prisma.MessageUncheckedUpdateInput, 'content'>
