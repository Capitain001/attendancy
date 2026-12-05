//apps/web/src/services/message/actions/message.bridge.ts
'use server'
import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { ERRORS, ERROR_CODES } from '@/config'
import { buildError } from '@/utils/server/error'
import { isChannelMember } from '@/services/channel-member/server'
import { getBridgeMessagesSchema } from '../validation'
import type { GetBridgeMessagesInput } from '../validation'
import { getBridgeMessages } from '../database'
import { MESSAGE } from '../policy'

// Lecture du pont : les messages que le serveur a reçus, pour les redistribuer au LAN.
// L'organisation et l'identité viennent de la session ; chaque canal doit être visible de la
// session (membre du canal, de son organisation).
//
// Un lot refusé en bloc (non authentifié, lot invalide) renvoie { error, code }. Sinon { data } :
// un résultat par canal, dans l'ordre d'envoi, soit ses messages, soit son refus ({ error, code }).
// Un canal refusé ou en erreur n'arrête pas les autres.
export async function getBridgeMessagesAction(input: GetBridgeMessagesInput) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error, code: auth.code }
  const { user, orgId } = auth.data

  const parsed = v.safeParse(getBridgeMessagesSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? ERRORS.BAD_REQUEST, code: ERROR_CODES.VALIDATION }
  }

  const results = await Promise.all(
    parsed.output.channels.map(async ({ channelId, cursor }) => {
      try {
        if (!(await isChannelMember({ channelId, userId: user.id, orgId }))) {
          return { channelId, ...MESSAGE.ERRORS.NOT_MEMBER }
        }
        return { channelId, ...(await getBridgeMessages(channelId, orgId, cursor)) }
      } catch (e) {
        return { channelId, ...buildError(e) }
      }
    }),
  )
  return { data: results }
}
