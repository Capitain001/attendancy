// src/services/device/database/device-session.integration.test.ts
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  expireSessionOnLogout,
  revokeDevice,
  revokeSession,
  setDevicePushToken,
  upsertDeviceOnLogin,
} from './device.mutations'
import { getPushTokens } from './device.queries'

const testDatabaseUrl = process.env.DATABASE_URL
if (!testDatabaseUrl) {
  throw new Error('DATABASE_URL must point to TEST_DATABASE_URL for integration tests')
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl }) })
const suffix = randomUUID()
const sharedDeviceId = `integration-device-${suffix}`
const userEmails = [`device-owner-${suffix}@test.local`, `other-owner-${suffix}@test.local`]
let userIds: string[] = []

beforeAll(async () => {
  const users = await Promise.all(
    userEmails.map((email) => db.user.create({ data: { email }, select: { id: true } })),
  )
  userIds = users.map(({ id }) => id)
})

afterAll(async () => {
  if (userIds.length) {
    await db.userSession.deleteMany({ where: { userId: { in: userIds } } })
    await db.userDevice.deleteMany({ where: { userId: { in: userIds } } })
    await db.user.deleteMany({ where: { id: { in: userIds } } })
  }
  await db.$disconnect()
})

describe('device session lifecycle — integration DB', () => {
  it('registers sessions per user and expires only the authenticated user device sessions on logout', async () => {
    const [ownerId, otherUserId] = userIds

    const ownerLogin = await upsertDeviceOnLogin({
      userId: ownerId,
      deviceId: sharedDeviceId,
      userAgent: null,
      ipAddress: null,
      authSessionId: `auth-${suffix}-1`,
    })
    const ownerSecondLogin = await upsertDeviceOnLogin({
      userId: ownerId,
      deviceId: sharedDeviceId,
      userAgent: null,
      ipAddress: null,
      authSessionId: `auth-${suffix}-2`,
    })
    const otherUserLogin = await upsertDeviceOnLogin({
      userId: otherUserId,
      deviceId: sharedDeviceId,
      userAgent: null,
      ipAddress: null,
      authSessionId: `auth-${suffix}-other`,
    })

    expect(ownerSecondLogin.device.id).toBe(ownerLogin.device.id)
    expect(ownerSecondLogin.session.id).not.toBe(ownerLogin.session.id)
    expect(otherUserLogin.device.id).not.toBe(ownerLogin.device.id)

    const result = await expireSessionOnLogout(ownerId, sharedDeviceId)

    expect(result.count).toBe(2)
    const [ownerSessions, otherUserSessions] = await Promise.all([
      db.userSession.findMany({
        where: { userId: ownerId },
        orderBy: { createdAt: 'asc' },
        select: { status: true, revokedReason: true },
      }),
      db.userSession.findMany({
        where: { userId: otherUserId },
        select: { status: true, revokedReason: true },
      }),
    ])

    expect(ownerSessions).toHaveLength(2)
    expect(ownerSessions.every(({ status, revokedReason }) =>
      status === 'EXPIRED' && revokedReason === 'USER_LOGOUT',
    )).toBe(true)
    expect(otherUserSessions).toEqual([{ status: 'ACTIVE', revokedReason: null }])
  })
})

describe('push token contract — integration DB', () => {
  // Connexion d'un utilisateur sur une installation, puis pose de son token
  const login = (userId: string, deviceId: string, authSessionId: string) =>
    upsertDeviceOnLogin({ userId, deviceId, userAgent: null, ipAddress: null, authSessionId, app: 'TEACHER' })
  const setToken = (userId: string, deviceId: string, authSessionId: string, token: string) =>
    setDevicePushToken({ userId, deviceId, authSessionId, token, app: 'TEACHER' })

  it('moves a token to the last account and clears it on logout', async () => {
    const [ownerId, otherId] = userIds
    const device = `push-shared-${suffix}`
    const token = `token-shared-${suffix}`
    await login(ownerId, device, `p1-${suffix}`)
    await login(otherId, device, `p2-${suffix}`)

    expect(await setToken(ownerId, device, `p1-${suffix}`, token)).toBe(true)
    expect(await setToken(otherId, device, `p2-${suffix}`, token)).toBe(true)
    expect(await getPushTokens(ownerId, 'TEACHER')).not.toContain(token)
    expect(await getPushTokens(otherId, 'TEACHER')).toEqual([token])
    expect(await getPushTokens(otherId, 'CHAT')).toEqual([])

    await expireSessionOnLogout(otherId, device)
    expect(await getPushTokens(otherId, 'TEACHER')).toEqual([])
    expect(await setToken(otherId, device, `p2-${suffix}`, token)).toBe(false)
  })

  it('keeps a revoked device out until a new authentication', async () => {
    const [ownerId] = userIds
    const device = `push-revoked-${suffix}`
    const token = `token-revoked-${suffix}`
    const first = await login(ownerId, device, `r1-${suffix}`)
    await setToken(ownerId, device, `r1-${suffix}`, token)

    await revokeDevice(first.device.id, ownerId, 'USER_REVOKED_DEVICE')
    expect(await getPushTokens(ownerId, 'TEACHER')).not.toContain(token)

    // Même connexion (réparation de clé) : toujours révoqué
    const repair = await login(ownerId, device, `r1-${suffix}`)
    expect(repair.device.revokedAt).not.toBeNull()
    expect(await setToken(ownerId, device, `r1-${suffix}`, token)).toBe(false)

    // Nouveau mot de passe : rétabli
    const again = await login(ownerId, device, `r2-${suffix}`)
    expect(again.device.revokedAt).toBeNull()
    expect(await setToken(ownerId, device, `r2-${suffix}`, token)).toBe(true)
  })

  it('refuses the token of a revoked session, even after it registers again', async () => {
    const [ownerId] = userIds
    const device = `push-session-${suffix}`
    const token = `token-session-${suffix}`
    const first = await login(ownerId, device, `s1-${suffix}`)
    await setToken(ownerId, device, `s1-${suffix}`, token)

    await revokeSession(first.session.id, ownerId, 'USER_REVOKED_DEVICE')
    expect(await getPushTokens(ownerId, 'TEACHER')).not.toContain(token)

    await login(ownerId, device, `s1-${suffix}`)
    expect(await setToken(ownerId, device, `s1-${suffix}`, token)).toBe(false)
  })
})

