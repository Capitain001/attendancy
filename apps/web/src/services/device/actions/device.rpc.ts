// src/services/device/actions/device.rpc.ts
'use server'
import { headers } from 'next/headers'
import { getUserInfo } from '@/modules/user'
import { ERRORS } from '@/config'
import * as v from 'valibot'
import { getSessionIdFromAccessToken } from '../utils'
import { captureDeviceSession, endSessionForUser, savePushToken } from '../server/device-session'
import {
  deviceIdInputSchema,
  registerDeviceInputSchema,
  setPushTokenSchema,
  type DeviceIdInput,
  type RegisterDeviceInput,
  type SetPushTokenInput,
} from '../validation'

// Identifiant de la connexion Supabase, lu dans le bearer
async function getBearerSessionId() {
  const bearer = (await headers()).get('authorization')?.slice(7)
  return bearer ? getSessionIdFromAccessToken(bearer) ?? undefined : undefined
}

// userId vient du token, jamais de l'input. deviceId, publicKey et app viennent du client.
export async function registerDeviceAction(input: RegisterDeviceInput) {
  const parsed = v.safeParse(registerDeviceInputSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  const user = await getUserInfo({ cache: false })
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }

  return captureDeviceSession({
    userId: user.id,
    deviceId: parsed.output.deviceId,
    publicKey: parsed.output.publicKey,
    app: parsed.output.app,
    authSessionId: await getBearerSessionId(),
  })
}

export async function endSessionAction(input: DeviceIdInput) {
  const parsed = v.safeParse(deviceIdInputSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  const user = await getUserInfo({ cache: false })
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }
  return endSessionForUser({ userId: user.id, deviceId: parsed.output.deviceId })
}

// À appeler après la connexion, à chaque ouverture et à chaque renouvellement du token
export async function setPushTokenAction(input: SetPushTokenInput) {
  const parsed = v.safeParse(setPushTokenSchema, input)
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? 'Données invalides' }

  const user = await getUserInfo({ cache: false })
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED }

  const authSessionId = await getBearerSessionId()
  if (!authSessionId) return { error: ERRORS.AUTH.UNAUTHORIZED }

  return savePushToken({ ...parsed.output, userId: user.id, authSessionId })
}
