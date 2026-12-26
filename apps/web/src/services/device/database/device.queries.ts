// src/services/device/database/device.queries.ts
import { cacheTag, cacheLife } from 'next/cache'
import { prisma } from '@/lib/prisma'
import type { UserApp } from '@/generated/prisma/client'
import { CACHE } from '@/cache/server/key';

export async function getUserDevices(userId: string) {
  'use cache'
  cacheTag(CACHE.USER_DEVICES(userId))
  cacheLife('minutes')

  return prisma.userDevice.findMany({
    where: { userId },
    select: {
      id: true,
      deviceId: true,
      deviceType: true,
      os: true,
      osVersion: true,
      browser: true,
      browserVersion: true,
      label: true,
      isTrusted: true,
      firstSeenAt: true,
      lastSeenAt: true,
      lastIpAddress: true,
      revokedAt: true,
    },
    orderBy: { lastSeenAt: 'desc' },
  })
}

export async function getUserSessions(userId: string, deviceId?: string) {
  'use cache'
  cacheTag(CACHE.USER_SESSIONS(userId))
  cacheLife('minutes')

  return prisma.userSession.findMany({
    where: { userId, ...(deviceId ? { deviceId } : {}) },
    select: {
      id: true,
      status: true,
      ipAddress: true,
      orgId: true,
      createdAt: true,
      lastActivityAt: true,
      revokedAt: true,
      revokedReason: true,
      device: {
        select: { id: true, browser: true, os: true, deviceType: true },
      },
    },
    orderBy: { lastActivityAt: 'desc' },
    take: 50,
  })
}

export async function getSession(sessionId: string) {
  'use cache'
  cacheTag(CACHE.USER_SESSION(sessionId))
  cacheLife('minutes')

  return prisma.userSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true, orgId: true, status: true, authSessionId: true },
  })
}

// Clés publiques des appareils non révoqués d'un utilisateur, pour vérifier la signature de ses messages.
// Sans "use cache" : un appareil révoqué ne doit plus pouvoir signer pendant la durée d'un cache.
export async function getDeviceKeys(userId: string) {
  const devices = await prisma.userDevice.findMany({
    where: { userId, revokedAt: null, publicKey: { not: null } },
    select: { publicKey: true },
  })
  return devices.flatMap((d) => (d.publicKey ? [d.publicKey] : []))
}

// Tokens FCM d'un utilisateur pour une app donnée : token présent = installation connectée.
// Sans "use cache" : une déconnexion doit prendre effet à l'envoi suivant.
export async function getPushTokens(userId: string, app: UserApp) {
  const devices = await prisma.userDevice.findMany({
    where: { userId, app, revokedAt: null, pushToken: { not: null } },
    select: { pushToken: true },
  })
  return devices.flatMap((d) => (d.pushToken ? [d.pushToken] : []))
}
