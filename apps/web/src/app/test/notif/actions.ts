'use server'

import { notFound } from 'next/navigation'
import { testPagesAllowed } from '@/lib/test-pages'

import * as v from 'valibot'
import { authAccess } from '@/services/auth'
import { getPushTokens } from '@/services/device/server'
import { sendPushNotificationToUserById } from '@/services/notification/server'
import { isFcmConfigured } from '@/modules/notification/server'
import { Resource } from '@/generated/prisma/browser'

const testFcmSchema = v.object({
  resourceType: v.picklist([Resource.SCHEDULE, Resource.ATTENDANCE]),
  message: v.pipe(v.string(), v.trim(), v.minLength(1, 'Message requis'), v.maxLength(240)),
})

export type FcmTestStatus =
  | { authenticated: false; error: string }
  | {
      authenticated: true
      userId: string
      email: string | null
      fcmConfigured: boolean
      teacherTokenCount: number
    }

export async function getFcmTestStatusAction(): Promise<FcmTestStatus> {
  // Les actions restent appelables hors de la page : même règle que le layout
  if (!testPagesAllowed()) notFound()

  const auth = await authAccess()
  if (!auth.data) {
    return { authenticated: false, error: auth.error }
  }

  const { user } = auth.data
  const tokens = await getPushTokens(user.id, 'TEACHER')

  return {
    authenticated: true,
    userId: user.id,
    email: user.email ?? null,
    fcmConfigured: isFcmConfigured(),
    teacherTokenCount: tokens.length,
  }
}

export async function sendTestFcmAction(input: {
  resourceType: 'SCHEDULE' | 'ATTENDANCE'
  message: string
}) {
  // Les actions restent appelables hors de la page : même règle que le layout
  if (!testPagesAllowed()) notFound()

  const auth = await authAccess()
  if (!auth.data) {
    return { success: false as const, error: auth.error }
  }

  const parsed = v.safeParse(testFcmSchema, input)
  if (!parsed.success) {
    return { success: false as const, error: parsed.issues[0]?.message ?? 'Données invalides' }
  }

  const result = await sendPushNotificationToUserById(auth.data.user.id, {
    message: parsed.output.message,
    resourceType: parsed.output.resourceType,
  })

  return result.success
    ? { success: true as const }
    : { success: false as const, error: result.error ?? "Échec de l'envoi" }
}
