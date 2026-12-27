// src/services/notification/push.ts
import { ERRORS } from '@/config'
import {
  isVapidConfigured,
  buildPushPayload,
  sendToDevice,
  analyzeSendResults,
  isFcmConfigured,
  sendFcmMessage,
} from '@/modules/notification/server'
import type { SendDeviceResult } from '@/modules/notification/types'
import { getPushTokens, clearPushTokens } from '@/services/device/server'
import { markSubscriptionExpired } from './database/push.mutations'
import { getActivePushSubscriptionsByUserId } from './database/push.queries'
import { createUserNotification } from './database/notification.mutations'
import type { NotificationPayload } from './types'

import { NOTIFICATION_CONFIG, NOTIFICATION_TITLES } from '@/config/notification'
import type { Resource } from '@/generated/prisma/browser'
import type { UserApp } from '@/generated/prisma/client'

// App native qui sait ouvrir chaque type de notification. Type absent : pas de push natif.
const TARGET_APP: Partial<Record<Resource, UserApp>> = {
  SCHEDULE: 'TEACHER',
  ATTENDANCE: 'TEACHER',
  MESSAGE: 'CHAT',
}

// Canal Android créé par chaque app ; `chat` n'en crée pas encore
const ANDROID_CHANNEL: Partial<Record<UserApp, string>> = {
  TEACHER: 'courses',
}

export function resolveTitle(resourceType?: Resource): string {
  return resourceType && resourceType in NOTIFICATION_TITLES
    ? NOTIFICATION_TITLES[resourceType as keyof typeof NOTIFICATION_TITLES]
    : 'Notification 🔔'
}

type Delivery = {
  userId: string
  notificationId: string
  payload: NotificationPayload
  expiresAt?: Date
}

// Données jointes au push : le client s'en sert pour ouvrir le bon écran
function buildData({ userId, notificationId, payload }: Delivery) {
  const data = {
    userId,
    notificationId,
    resourceType: payload.resourceType,
    resourceId: payload.resourceId,
    event: payload.event,
    kind: payload.kind,
  }
  // FCM n'accepte que des chaînes : les champs absents sont retirés
  return Object.fromEntries(
    Object.entries(data).filter((entry): entry is [string, string] => !!entry[1]),
  )
}

// ─── Canal Web Push ───────────────────────────────────────────────────────────

async function sendWebPush(delivery: Delivery) {
  const { userId, payload, expiresAt } = delivery
  if (!isVapidConfigured()) return false

  const subscriptions = await getActivePushSubscriptionsByUserId(userId)
  if (subscriptions.length === 0) return false

  const pushPayload = buildPushPayload({
    title: payload.title ?? resolveTitle(payload.resourceType),
    body: payload.message,
    icon: NOTIFICATION_CONFIG.defaultIcon,
    data: buildData(delivery),
  })
  const results = await Promise.allSettled(
    subscriptions.map((sub) => sendToDevice(sub, pushPayload, expiresAt)),
  )

  // Nettoyage des abonnements révoqués (410 Gone) — fire-and-forget
  results
    .filter(
      (r): r is PromiseFulfilledResult<SendDeviceResult> =>
        r.status === 'fulfilled' && r.value.shouldMarkExpired,
    )
    .forEach((r) => markSubscriptionExpired(r.value.endpoint).catch(() => { }))

  return analyzeSendResults(results).successful > 0
}

// ─── Canal natif (FCM) ────────────────────────────────────────────────────────

async function sendNativePush(delivery: Delivery) {
  const { userId, payload, expiresAt } = delivery
  const app = payload.resourceType && TARGET_APP[payload.resourceType]
  if (!app || !isFcmConfigured()) return false

  // Pas de repli sur une autre app : sans installation de la bonne app, rien ne part
  const tokens = await getPushTokens(userId, app)
  if (tokens.length === 0) return false

  const { successCount, deadTokens } = await sendFcmMessage({
    tokens,
    title: payload.title ?? resolveTitle(payload.resourceType),
    body: payload.message,
    data: buildData(delivery),
    expiresAt,
    channelId: ANDROID_CHANNEL[app],
  })
  if (deadTokens.length > 0) await clearPushTokens(deadTokens).catch(() => { })

  return successCount > 0
}

// ─── Point d'entrée ───────────────────────────────────────────────────────────

/**
 * Persiste la notification en base, puis l'envoie sur les deux canaux.
 * L'échec d'un canal ne bloque pas l'autre.
 * Pas d'auth requise — fonction serveur interne (jamais exposée directement en Server Action).
 */
export async function sendPushNotificationToUserById(
  userId: string,
  payload: NotificationPayload,
  /** expiresAt : au-delà, le push n'a plus d'intérêt (rappel de cours) ; l'historique reste. */
  { expiresAt }: { expiresAt?: Date } = {},
) {
  try {
    // L'historique d'abord : il ne dépend d'aucun canal ni d'aucune configuration
    const notification = await createUserNotification({ userId, data: payload })

    if (!notification) return { success: false, error: 'Notification déjà émise' }

    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      return { success: false, error: 'Notification expirée : enregistrée sans envoi push' }
    }

    const delivery = { userId, notificationId: notification.id, payload, expiresAt }
    const results = await Promise.allSettled([sendWebPush(delivery), sendNativePush(delivery)])

    results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .forEach((r) => console.error('[notification] échec d\'un canal push:', r.reason))

    if (results.some((r) => r.status === 'fulfilled' && r.value)) return { success: true }
    return { success: false, error: 'Aucun appareil push actif pour cet utilisateur' }
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : ERRORS.SERVER,
    }
  }
}
