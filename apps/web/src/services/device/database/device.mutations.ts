// src/services/device/database/device.mutations.ts
import { UAParser } from 'ua-parser-js'
import { prisma } from '@/lib/prisma'
import { tryConstraint } from '@/utils/server/prisma'
import { invalidateEvent } from '@/cache/server/graph'
import type { DeviceType, SessionRevokeReason } from '@/generated/prisma/client'

// Mappe le type ua-parser-js sur l'enum Prisma — parsing isolé ici, pas dans
// les actions (SKILL.md : Prisma + data-shaping du write restent en database/).
function toDeviceType(uaDeviceType?: string): DeviceType {
  if (uaDeviceType === 'mobile') return 'MOBILE'
  if (uaDeviceType === 'tablet') return 'TABLET'
  if (uaDeviceType === undefined) return 'DESKTOP' // pas de "device.type" chez ua-parser = poste fixe
  return 'UNKNOWN'
}

export async function upsertDeviceOnLogin(input: {
  userId: string
  deviceId: string
  userAgent: string | null
  ipAddress: string | null
  authSessionId: string | null
  publicKey?: string | null
}) {
  const { userId, deviceId, userAgent, ipAddress, authSessionId, publicKey = null } = input
  const ua = userAgent ? new UAParser(userAgent).getResult() : null

  const device = await tryConstraint(
    prisma.userDevice.upsert({
      where: { userId_deviceId: { userId, deviceId } },
      create: {
        userId,
        deviceId,
        deviceType: toDeviceType(ua?.device.type),
        os: ua?.os.name ?? null,
        osVersion: ua?.os.version ?? null,
        browser: ua?.browser.name ?? null,
        browserVersion: ua?.browser.version ?? null,
        lastIpAddress: ipAddress,
        publicKey,
      },
      update: {
        lastSeenAt: new Date(),
        lastIpAddress: ipAddress,
        // revokedAt n'est PAS remis à null ici : un device révoqué qui
        // reconnecte ne redevient pas "de confiance" silencieusement — la
        // levée de revocation est un acte explicite, non exposé pour
        // l'instant (pas de besoin métier identifié).
        // publicKey n'est PAS écrasée ici non plus : sinon un jeton volé pourrait
        // substituer la clé de l'appareil. Une rotation sera un acte explicite séparé.
      },
      select: { id: true, revokedAt: true, publicKey: true },
    }),
  )

  // Clé fournie différente de celle déjà enregistrée (ex. stockage client vidé alors que le
  // deviceId a survécu) : on ne remplace rien, on le signale pour que le client réagisse.
  let publicKeyMismatch = false

  if (publicKey) {
    if (device.publicKey === null) {
      // Appareil antérieur à la fonctionnalité : première pose de la clé. Le filtre
      // `publicKey: null` rend l'écriture atomique (une clé déjà posée n'est jamais écrasée).
      // Un appareil révoqué n'enregistre pas de clé.
      if (!device.revokedAt) {
        await tryConstraint(
          prisma.userDevice.updateMany({
            where: { id: device.id, publicKey: null, revokedAt: null },
            data: { publicKey },
          }),
        )
      }
    } else if (device.publicKey !== publicKey) {
      publicKeyMismatch = true
    }
  }

  const session = await tryConstraint(
    prisma.userSession.create({
      data: {
        userId,
        deviceId: device.id,
        ipAddress,
        userAgent,
        authSessionId,
      },
      select: { id: true, deviceId: true, createdAt: true },
    }),
  )

  await invalidateEvent('DEVICE_SESSION_CREATED', userId)
  // La clé stockée n'est pas renvoyée au client : seulement le résultat de la comparaison
  return {
    device: { id: device.id, revokedAt: device.revokedAt },
    session,
    publicKeyMismatch,
  }
}

// Clôture "naturelle" (logout explicite) — status EXPIRED, pas REVOKED :
// REVOKED est réservé à une action volontaire depuis l'écran de gestion des
// appareils (revokeSession / revokeDevice ci-dessous).
export async function expireSessionOnLogout(userId: string, deviceId: string) {
  const session = await tryConstraint(
    prisma.userSession.updateMany({
      where: { userId, device: { deviceId }, status: 'ACTIVE' },
      data: { status: 'EXPIRED', revokedAt: new Date(), revokedReason: 'USER_LOGOUT' },
    }),
  )

  await invalidateEvent('DEVICE_SESSION_ENDED', userId)
  return session
}

export async function revokeSession(
  sessionId: string,
  userId: string,
  reason: SessionRevokeReason,
) {
  const session = await tryConstraint(
    prisma.userSession.update({
      where: { id: sessionId, userId },
      data: { status: 'REVOKED', revokedAt: new Date(), revokedReason: reason },
      select: { id: true, deviceId: true, authSessionId: true },
    }),
  )

  await invalidateEvent('DEVICE_SESSION_REVOKED', userId)
  return session
}

export async function revokeDevice(
  deviceId: string,
  userId: string,
  reason: SessionRevokeReason,
) {
  const [device] = await prisma.$transaction([
    prisma.userDevice.update({
      where: { id: deviceId, userId },
      data: { revokedAt: new Date() },
      select: { id: true },
    }),
    prisma.userSession.updateMany({
      where: { deviceId, userId, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: new Date(), revokedReason: reason },
    }),
  ])

  await invalidateEvent('DEVICE_REVOKED', userId)
  return device
}

export async function touchSessionActivity(sessionId: string) {
  return tryConstraint(
    prisma.userSession.update({
      where: { id: sessionId, status: 'ACTIVE' },
      data: { lastActivityAt: new Date() },
      select: { id: true },
    }),
  )
}

export async function updateDeviceLabel(deviceId: string, userId: string, label: string | null) {
  const device = await tryConstraint(
    prisma.userDevice.update({
      where: { id: deviceId, userId },
      data: { label },
      select: { id: true, label: true },
    }),
  )
  await invalidateEvent('DEVICE_UPDATED', userId)
  return device
}

export async function setDeviceTrusted(deviceId: string, userId: string, isTrusted: boolean) {
  const device = await tryConstraint(
    prisma.userDevice.update({
      where: { id: deviceId, userId },
      data: { isTrusted },
      select: { id: true, isTrusted: true },
    }),
  )
  await invalidateEvent('DEVICE_UPDATED', userId)
  return device
}
