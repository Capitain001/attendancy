// src/services/message/database/message.signature.ts
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'
import { getDeviceKeys } from '@/services/device/server'
import { MESSAGE, type MessageRefusal } from '../policy'

// Vérifie la signature d'un message contre les clés publiques de son auteur.
// L'enveloppe ne porte pas de deviceId : on essaie chaque clé non révoquée de l'utilisateur.
// Limite connue : un appareil révoqué n'est plus accepté, y compris pour un message signé
// avant sa révocation et synchronisé après.

// Clé ou signature mal formée = signature fausse, jamais une exception
async function verifies(signature: Uint8Array, payload: Uint8Array, publicKey: string) {
  try {
    return await ed.verifyAsync(signature, payload, new Uint8Array(Buffer.from(publicKey, 'base64')))
  } catch {
    return false
  }
}

export async function checkSignature(
  m: {
    id: string
    channelId: string
    // Auteur dont les clés vérifient la signature. Message normal : la session, jamais l'entrée.
    // Message relayé : l'auteur déclaré par le message, que SEULE sa signature prouve. Dans les
    // deux cas c'est lui qui est signé : un message signé au nom d'un autre échoue donc ici,
    // sans contrôle séparé.
    userId: string
    content: string
    parentId?: string | null
    // Date déclarée par le client, avant le plafonnement R3 (c'est elle qui a été signée)
    createdAt?: Date
    signature?: Uint8Array
  },
  // `required` : l'appelant exige la signature, quel que soit MESSAGE.SIGNATURE_REQUIRED.
  // Messages relayés : sans signature, rien ne prouve l'auteur.
  options: { required?: boolean } = {},
): Promise<MessageRefusal | null> {
  if (!m.signature) return options.required || MESSAGE.SIGNATURE_REQUIRED ? 'SIGNATURE_MISSING' : null
  // Le client signe toujours une date : sans elle, rien à vérifier
  if (!m.createdAt) return 'SIGNATURE_INVALID'

  const keys = await getDeviceKeys(m.userId)
  if (keys.length === 0) return 'SIGNATURE_KEY_UNKNOWN'

  // Mêmes octets que ceux signés par le client (packages/chat/src/signature.ts).
  // toISOString redonne la chaîne envoyée : le client envoie lui-même un toISOString().
  const payload = signingPayload({
    v: 1,
    id: m.id,
    channelId: m.channelId,
    authorId: m.userId,
    content: m.content,
    parentId: m.parentId ?? null,
    createdAt: m.createdAt.toISOString(),
  })

  for (const key of keys) {
    if (await verifies(m.signature, payload, key)) return null
  }
  return 'SIGNATURE_INVALID'
}
