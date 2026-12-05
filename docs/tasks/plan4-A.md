Tu as raison : j'ai envoyé le client sans renvoyer le serveur dans le même message. Voici les quatre fichiers serveur complets, c'est l'ensemble qui est cohérent avec `login.ts`. Le schéma Prisma ne change pas.

```typescript
// src/services/device/validation.ts
import * as v from 'valibot'

export const deviceIdInputSchema = v.object({
  deviceId: v.pipe(v.string(), v.minLength(8, 'deviceId invalide'), v.maxLength(200)),
})
export type DeviceIdInput = v.InferInput<typeof deviceIdInputSchema>

// Clé publique Ed25519 en base64 standard : 32 octets = 43 caractères + 1 "=" de padding.
// Le regex fixe exactement cette forme, donc une chaîne quelconque est refusée.
export const publicKeySchema = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z0-9+/]{43}=$/, 'Clé publique invalide'),
)

// Enregistrement à la connexion : deviceId + clé publique optionnelle.
// Schéma distinct de deviceIdInputSchema pour que endSessionAction n'accepte pas de clé.
export const registerDeviceInputSchema = v.object({
  deviceId: deviceIdInputSchema.entries.deviceId,
  publicKey: v.optional(publicKeySchema),
})
export type RegisterDeviceInput = v.InferInput<typeof registerDeviceInputSchema>

export const captureLoginDeviceSchema = v.object({
  userId: v.pipe(v.string(), v.uuid('ID invalide')),
  // Généré côté serveur (cookie posé par le middleware) — pas un UUID
  // Postgres, juste un identifiant opaque (cf. Invitation.token).
  deviceId: deviceIdInputSchema.entries.deviceId,
  authSessionId: v.optional(v.string()), // claim session_id du JWT, best-effort
  // Absente pour le flux cookie (captureLoginDevice) : seul le client natif la fournit
  publicKey: v.optional(publicKeySchema),
})
export type CaptureLoginDeviceInput = v.InferInput<typeof captureLoginDeviceSchema>
export type CaptureLoginDeviceOutput = v.InferOutput<typeof captureLoginDeviceSchema>

export const endSessionOnLogoutSchema = v.object({
  userId: v.pipe(v.string(), v.uuid('ID invalide')),
  deviceId: deviceIdInputSchema.entries.deviceId,
})
export type EndSessionOnLogoutInput = v.InferInput<typeof endSessionOnLogoutSchema>

export const revokeSessionSchema = v.object({
  sessionId: v.pipe(v.string(), v.uuid('ID invalide')),
})
export type RevokeSessionInput = v.InferInput<typeof revokeSessionSchema>

export const revokeDeviceSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')), // id interne UserDevice.id, pas le cookie
})
export type RevokeDeviceInput = v.InferInput<typeof revokeDeviceSchema>

export const updateDeviceLabelSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')),
  label: v.nullable(v.pipe(v.string(), v.maxLength(50, 'Nom trop long (50 car. max)'))),
})
export type UpdateDeviceLabelInput = v.InferInput<typeof updateDeviceLabelSchema>

export const setDeviceTrustedSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')),
  isTrusted: v.boolean(),
})
export type SetDeviceTrustedInput = v.InferInput<typeof setDeviceTrustedSchema>
```

```typescript
// src/services/device/actions/device.rpc.ts
'use server'
import { headers } from 'next/headers'
import { getUserInfo } from '@/modules/user'
import { ERRORS } from '@/config'
import * as v from 'valibot'
import { getSessionIdFromAccessToken } from '../utils'
import { captureDeviceSession, endSessionForUser } from '../server/device-session'
import {
  deviceIdInputSchema,
  registerDeviceInputSchema,
  type DeviceIdInput,
  type RegisterDeviceInput,
} from '../validation'

// userId vient du token, jamais de l'input. deviceId et publicKey viennent du client.
export async function registerDeviceAction(input: RegisterDeviceInput) {
  const parsed = v.safeParse(registerDeviceInputSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  const user = await getUserInfo({ cache: false })
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }

  const bearer = (await headers()).get('authorization')?.slice(7)
  const authSessionId = bearer ? getSessionIdFromAccessToken(bearer) ?? undefined : undefined

  return captureDeviceSession({
    userId: user.id,
    deviceId: parsed.output.deviceId,
    publicKey: parsed.output.publicKey,
    authSessionId,
  })
}

export async function endSessionAction(input: DeviceIdInput) {
  const parsed = v.safeParse(deviceIdInputSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  const user = await getUserInfo({ cache: false })
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }
  return endSessionForUser({ userId: user.id, deviceId: parsed.output.deviceId })
}
```

```typescript
// apps/web/src/services/device/server/device-session.ts
import 'server-only'
import { cookies, headers } from 'next/headers'
import * as v from 'valibot'
import { ERRORS } from '@/config'
import { resolveDeviceId } from '@/lib/device'
import { getSessionIdFromAccessToken } from '../utils'
import {
  captureLoginDeviceSchema,
  endSessionOnLogoutSchema,
  type CaptureLoginDeviceInput,
  type EndSessionOnLogoutInput,
} from '../validation'
import { expireSessionOnLogout, upsertDeviceOnLogin } from '../database'

function extractRequestMeta(headersList: Awaited<ReturnType<typeof headers>>) {
  const userAgent = headersList.get('user-agent')
  const ipAddress =
    headersList.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headersList.get('x-real-ip') ??
    null

  return { userAgent, ipAddress }
}

export async function captureDeviceSession(input: CaptureLoginDeviceInput) {
  const parsed = v.safeParse(captureLoginDeviceSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? 'Données invalides' }
  }

  try {
    const requestHeaders = await headers()
    const { userAgent, ipAddress } = extractRequestMeta(requestHeaders)
    const result = await upsertDeviceOnLogin({
      ...parsed.output,
      authSessionId: parsed.output.authSessionId ?? null,
      // Sans ce champ explicite, la clé validée n'atteindrait jamais la mutation
      publicKey: parsed.output.publicKey ?? null,
      userAgent,
      ipAddress,
    })

    return { data: result }
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER }
  }
}

// Flux cookie (web) : pas de clé publique, le champ reste null
export async function captureLoginDevice(userId: string, accessToken: string) {
  const cookieStore = await cookies()
  const deviceId = resolveDeviceId(cookieStore)
  const authSessionId = getSessionIdFromAccessToken(accessToken) ?? undefined

  return captureDeviceSession({ userId, deviceId, authSessionId })
}

export async function endSessionForUser(input: EndSessionOnLogoutInput) {
  const parsed = v.safeParse(endSessionOnLogoutSchema, input)
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? 'Données invalides' }
  }

  try {
    await expireSessionOnLogout(parsed.output.userId, parsed.output.deviceId)
    return { data: true }
  } catch (error) {
    return { error: error instanceof Error ? error.message : ERRORS.SERVER }
  }
}
```

```typescript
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
  publicKey: string | null
}) {
  const { userId, deviceId, userAgent, ipAddress, authSessionId, publicKey } = input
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
```
