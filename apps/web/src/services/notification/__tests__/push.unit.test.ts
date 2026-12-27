import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createUserNotification: vi.fn(),
  getSubscriptions: vi.fn(),
  sendToDevice: vi.fn(),
  sendFcmMessage: vi.fn(),
  getPushTokens: vi.fn(),
  clearPushTokens: vi.fn(),
}))

vi.mock('@/modules/notification/server', () => ({
  isVapidConfigured: () => true,
  isFcmConfigured: () => true,
  buildPushPayload: () => 'payload',
  analyzeSendResults: (results: unknown[]) => ({ successful: results.length }),
  sendToDevice: mocks.sendToDevice,
  sendFcmMessage: mocks.sendFcmMessage,
}))
vi.mock('@/services/device/server', () => ({
  getPushTokens: mocks.getPushTokens,
  clearPushTokens: mocks.clearPushTokens,
}))
vi.mock('../database/push.mutations', () => ({ markSubscriptionExpired: vi.fn() }))
vi.mock('../database/push.queries', () => ({
  getActivePushSubscriptionsByUserId: mocks.getSubscriptions,
}))
vi.mock('../database/notification.mutations', () => ({
  createUserNotification: mocks.createUserNotification,
}))

import { sendPushNotificationToUserById } from '../push'

const schedule = { message: 'Cours déplacé', resourceType: 'SCHEDULE', resourceId: 'id-1' } as const

describe('sendPushNotificationToUserById', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createUserNotification.mockResolvedValue({ id: 'notification-id' })
    mocks.getSubscriptions.mockResolvedValue([])
    mocks.getPushTokens.mockResolvedValue(['alive', 'dead'])
    mocks.sendFcmMessage.mockResolvedValue({ successCount: 1, deadTokens: ['dead'] })
    mocks.clearPushTokens.mockResolvedValue({ count: 1 })
  })

  it('targets the app of the resource type and clears dead tokens', async () => {
    expect(await sendPushNotificationToUserById('u', schedule)).toEqual({ success: true })
    expect(mocks.getPushTokens).toHaveBeenCalledWith('u', 'TEACHER')
    expect(mocks.clearPushTokens).toHaveBeenCalledWith(['dead'])
    expect(mocks.sendFcmMessage.mock.calls[0][0].channelId).toBe('courses')
    expect(mocks.sendFcmMessage.mock.calls[0][0].data).toEqual({
      userId: 'u',
      notificationId: 'notification-id',
      resourceType: 'SCHEDULE',
      resourceId: 'id-1',
    })
  })

  it('sends messages to the chat app only', async () => {
    await sendPushNotificationToUserById('u', { message: 'Salut', resourceType: 'MESSAGE' })
    expect(mocks.getPushTokens).toHaveBeenCalledWith('u', 'CHAT')
  })

  it('records a type without target app and sends nothing natively', async () => {
    await sendPushNotificationToUserById('u', { message: 'Invitation', resourceType: 'INVITATION' })
    expect(mocks.createUserNotification).toHaveBeenCalledOnce()
    expect(mocks.getPushTokens).not.toHaveBeenCalled()
  })

  it('keeps FCM going when Web Push fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.getSubscriptions.mockRejectedValue(new Error('web'))
    expect(await sendPushNotificationToUserById('u', schedule)).toEqual({ success: true })
  })

  it('records an expired reminder without pushing it', async () => {
    const result = await sendPushNotificationToUserById('u', schedule, { expiresAt: new Date(0) })
    expect(result.success).toBe(false)
    expect(mocks.createUserNotification).toHaveBeenCalledOnce()
    expect(mocks.sendFcmMessage).not.toHaveBeenCalled()
  })
})
