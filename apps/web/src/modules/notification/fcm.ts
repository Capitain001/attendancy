// src/modules/notification/fcm.ts
// Envoi FCM. Aucun accès base : le service décide des destinataires et nettoie les tokens morts.
import 'server-only'
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getMessaging } from 'firebase-admin/messaging'

/** Codes FCM qui signifient que le token ne servira plus. */
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
])

export function isFcmConfigured(): boolean {
  return !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON
}

// Initialisation au premier envoi : une variable absente ou invalide ne casse pas le démarrage
function getFcm() {
  if (getApps().length === 0) {
    const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON!)
    initializeApp({
      credential: cert({
        projectId: account.project_id,
        clientEmail: account.client_email,
        privateKey: String(account.private_key).replace(/\\n/g, '\n'),
      }),
    })
  }
  return getMessaging()
}

export async function sendFcmMessage({
  tokens,
  title,
  body,
  data,
  expiresAt,
  channelId,
}: {
  tokens: string[]
  title: string
  body: string
  data: Record<string, string>
  /** Passé cet instant, FCM ne livre plus. */
  expiresAt?: Date
  /** Canal Android créé par l'app visée ; absent = canal par défaut de FCM. */
  channelId?: string
}) {
  const { responses, successCount } = await getFcm().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data,
    android: {
      priority: 'high',
      ...(channelId && { notification: { channelId } }),
      // ttl en millisecondes
      ...(expiresAt && { ttl: Math.max(expiresAt.getTime() - Date.now(), 0) }),
    },
  })

  const deadTokens = tokens.filter((_, i) => DEAD_TOKEN_CODES.has(responses[i]?.error?.code ?? ''))
  return { successCount, deadTokens }
}
