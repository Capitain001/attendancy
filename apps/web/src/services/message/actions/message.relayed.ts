// src/services/message/actions/message.relayed.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { relayedBatchSchema, relayedMessageSchema } from '../validation'
import type { RelayedBatchInput } from '../validation'
import { createRelayedMessage } from '../database'
import { signalBridge } from '../signal'

// Résultat d'UN message du lot : succès ({ data }) ou refus ({ error, code }).
// `id` est null si l'entrée est trop mal formée pour en avoir un.
type RelayedResult =
  | { id: string; data: Awaited<ReturnType<typeof createRelayedMessage>> }
  | { id: string | null; error: string; code: string }

// Messages relayés par un pont. L'ENVOYEUR (user) et l'organisation viennent de la session ;
// l'AUTEUR de chaque message vient du message et n'est cru que si sa signature est valide
// (voir createRelayedMessage). createMessageAction, elle, ne change pas : son auteur reste la session.
//
// Un lot refusé en bloc (non authentifié, trop grand, pas un tableau) renvoie { error, code }.
// Sinon { data } : un résultat par message, dans l'ordre d'envoi. Un refus n'arrête pas le lot.
export async function createRelayedMessagesAction(input: RelayedBatchInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error, code: auth.code }
  const { user, orgId } = auth.data

  const batch = v.safeParse(relayedBatchSchema, input)
  if (!batch.success) {
    return { error: batch.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION }
  }

  // Dans l'ordre : un parent relayé dans le même lot est inséré avant sa réponse.
  const results: RelayedResult[] = []
  const createdIn = new Set<string>()
  for (const raw of batch.output) {
    const parsed = v.safeParse(relayedMessageSchema, raw)
    if (!parsed.success) {
      const id =
        typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string' ? raw.id : null
      results.push({ id, error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION })
      continue
    }
    try {
      const data = await createRelayedMessage({ ...parsed.output, uploaderId: user.id, orgId })
      results.push({ id: parsed.output.id, data })
      if (data.created) createdIn.add(parsed.output.channelId)
    } catch (e) {
      results.push({ id: parsed.output.id, ...buildError(e) })
    }
  }
  if (createdIn.size > 0) signalBridge({ orgId, by: user.id, channelIds: [...createdIn] })
  return { data: results }
}
