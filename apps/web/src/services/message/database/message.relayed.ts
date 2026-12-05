import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { AppError } from '@/utils/server/error'
import { invalidateEvent } from '@/cache/server/graph'
import { isChannelMember } from '@/services/channel-member/server'
import type { RelayedMessageOutput } from '../validation'
import { getMessageById } from './message.queries'
import { checkParent, isReplay, isTrustedCreatedAt, MESSAGE, type MessageRefusal } from '../policy'
import { checkSignature } from './message.signature'

// Enregistre un message relayé par un pont : l'ENVOYEUR (uploaderId, la session) n'est pas
// l'AUTEUR (authorId, déclaré par le message). Le pont n'est jamais une identité d'auteur.
//
// Ce que le serveur croit, et pourquoi :
// - l'auteur n'est cru que si la signature est valide contre SES clés (seule preuve possible :
//   un pont sans la clé privée de l'auteur ne peut pas fabriquer un message en son nom) ;
// - la signature est OBLIGATOIRE ici, quel que soit MESSAGE.SIGNATURE_REQUIRED ;
// - l'auteur ET l'envoyeur doivent voir le canal (même orgId, celui de la session de l'envoyeur) :
//   l'auteur pour ne pas faire parler quelqu'un dans un canal fermé, l'envoyeur pour que le pont
//   ne pousse rien dans un canal qu'il n'est pas censé connaître.
//
// Idempotent par id, comme createMessage, avec une différence : l'id déjà pris par un autre
// auteur, canal ou parent n'est pas un rejeu mais un conflit (ID_TAKEN), jamais un succès.
// Un rejeu légitime passe avant TOUT contrôle (appartenance, parent, clés, signature) : il est
// cherché par id dès l'entrée. C'est le cas courant d'un pont qui rattrape son relais (ids déjà
// connus du serveur) : une lecture par id, sans vérification de signature, et un appareil révoqué
// ou un auteur sorti du canal depuis ne change rien à un message déjà enregistré.
//
//   { id, created: true, createdAt }  -> nouvelle insertion, cache invalidé
//   { id, created: false, createdAt } -> déjà existant, date d'origine retournée
//
// R3 : la date déclarée n'est retenue que si elle est plausible ; sinon heure du serveur. La
// signature se vérifie toujours sur la date DÉCLARÉE (avant plafonnement), car c'est elle qui a
// été signée : un message resté plus de 7 jours hors ligne est donc accepté, mais daté de sa
// synchronisation.
export async function createRelayedMessage({
  orgId,
  uploaderId,
  ...message
}: RelayedMessageOutput & { uploaderId: string; orgId: string }) {
  const { id, channelId, authorId, content } = message
  const parentId = message.parentId ?? null
  const now = new Date()
  const createdAt = isTrustedCreatedAt(message.createdAt, now) ? message.createdAt : now

  // Même message, même auteur, même canal, même parent : un vrai rejeu (R2)
  const findReplay = async () => {
    const existing = await getMessageById(id)
    return existing && isReplay(existing, { userId: authorId, channelId, parentId }) ? existing : null
  }

  // Rejeu d'abord, avant tout contrôle : voir l'en-tête
  const replayed = await findReplay()
  if (replayed) return { id, created: false, createdAt: replayed.createdAt }

  // Le rejeu a déjà été écarté en entrée : un refus est un refus
  const refuse = (refusal: MessageRefusal): never => {
    const e = MESSAGE.ERRORS[refusal]
    throw new AppError({ message: e.error, code: e.code })
  }

  if (!(await isChannelMember({ channelId, userId: authorId, orgId }))) return refuse('NOT_MEMBER')
  // Un pont qui relaie ses propres messages : un seul contrôle suffit
  if (uploaderId !== authorId && !(await isChannelMember({ channelId, userId: uploaderId, orgId }))) {
    return refuse('NOT_MEMBER')
  }

  // Même contrôle que createMessage : le parent existe, du même canal, non supprimé
  if (parentId) {
    const parent = await prisma.message.findUnique({
      where: { id: parentId },
      select: { channelId: true, deletedAt: true },
    })
    const refusal = checkParent(parent, channelId)
    if (refusal) return refuse(refusal)
  }

  // La seule preuve de l'auteur : sa signature, vérifiée contre SES clés, obligatoire ici.
  // message.createdAt (avant plafonnement) : c'est la date que l'auteur a signée.
  const signatureRefusal = await checkSignature(
    { id, channelId, userId: authorId, content, parentId, createdAt: message.createdAt, signature: message.signature },
    { required: true },
  )
  if (signatureRefusal) return refuse(signatureRefusal)

  // Ligne construite champ par champ : ni authorId ni uploaderId ne vont à Prisma.
  // updatedAt posé ici, à l'instant de l'insertion : c'est la date d'ARRIVÉE que lisent les autres
  // ponts (policy R4). Un message relayé arrive justement avec une createdAt ancienne.
  const { count } = await tryConstraint(
    prisma.message.createMany({
      data: [
        { id, channelId, userId: authorId, content, parentId, createdAt, updatedAt: new Date(), signature: message.signature },
      ],
      skipDuplicates: true,
    }),
  )
  if (count > 0) {
    await invalidateEvent('MESSAGE_CREATED', orgId, channelId)
    return { id, created: true, createdAt }
  }

  // Doublon apparu entre l'entrée et l'insertion (course) : succès seulement si c'est le même
  // message du même auteur, sinon conflit
  const replay = await findReplay()
  if (!replay) throw new AppError({ message: MESSAGE.ERRORS.ID_TAKEN.error, code: MESSAGE.ERRORS.ID_TAKEN.code })
  return { id, created: false, createdAt: replay.createdAt }
}
