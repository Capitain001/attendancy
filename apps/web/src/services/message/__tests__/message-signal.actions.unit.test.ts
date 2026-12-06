import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authAccess, signalBridge, createMessage, createRelayedMessage } = vi.hoisted(() => ({
  authAccess: vi.fn(),
  signalBridge: vi.fn(),
  createMessage: vi.fn(),
  createRelayedMessage: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('../signal', () => ({ signalBridge }))
vi.mock('../database', () => ({
  createMessage,
  createRelayedMessage,
  removeMessage: vi.fn(),
  updateMessage: vi.fn(),
}))

import { createMessageAction } from '../actions/message.mutations'
import { createRelayedMessagesAction } from '../actions/message.relayed'

const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const SIG = Buffer.alloc(64).toString('base64')

const relayed = (id: string, channelId: string) => ({
  id,
  channelId,
  authorId: A,
  content: `message ${id}`,
  parentId: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  signature: SIG,
})

beforeEach(() => {
  authAccess.mockReset().mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
  signalBridge.mockReset()
  createMessage.mockReset()
  createRelayedMessage.mockReset()
})

describe('signal du pont : createMessageAction', () => {
  const input = { id: mid(1), channelId: CH, content: 'salut' }

  it('message créé : un signal pour son canal, avec l’envoyeur de la session', async () => {
    createMessage.mockResolvedValue({ id: input.id, created: true, createdAt: new Date() })
    await createMessageAction(input)
    expect(signalBridge).toHaveBeenCalledTimes(1)
    expect(signalBridge).toHaveBeenCalledWith({ orgId: ORG, by: H, channelIds: [CH] })
  })

  it('rejeu (created: false) : aucun signal', async () => {
    createMessage.mockResolvedValue({ id: input.id, created: false, createdAt: new Date() })
    await createMessageAction(input)
    expect(signalBridge).not.toHaveBeenCalled()
  })

  it('refus : aucun signal', async () => {
    createMessage.mockRejectedValue(new Error('refusé'))
    await createMessageAction(input)
    expect(signalBridge).not.toHaveBeenCalled()
  })
})

describe('signal du pont : createRelayedMessagesAction', () => {
  it('un seul signal, pour les canaux distincts où un message a été créé', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => ({
      id: m.id,
      created: m.id !== mid(3),
      createdAt: new Date(),
    }))
    await createRelayedMessagesAction([
      relayed(mid(1), CH),
      relayed(mid(2), CH),
      relayed(mid(3), CH2),
    ])
    expect(signalBridge).toHaveBeenCalledTimes(1)
    expect(signalBridge).toHaveBeenCalledWith({ orgId: ORG, by: H, channelIds: [CH] })
  })

  it('un canal où un message est créé après un rejeu est signalé', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => ({
      id: m.id,
      created: m.id !== mid(1),
      createdAt: new Date(),
    }))
    await createRelayedMessagesAction([relayed(mid(1), CH2), relayed(mid(2), CH2), relayed(mid(3), CH)])
    expect(signalBridge).toHaveBeenCalledTimes(1)
    const { channelIds } = signalBridge.mock.calls[0]![0] as { channelIds: string[] }
    expect([...channelIds].sort()).toEqual([CH, CH2].sort())
  })

  it('que des rejeux ou des refus : aucun signal', async () => {
    createRelayedMessage.mockImplementation(async (m: { id: string }) => {
      if (m.id === mid(2)) throw new Error('refusé')
      return { id: m.id, created: false, createdAt: new Date() }
    })
    await createRelayedMessagesAction([relayed(mid(1), CH), relayed(mid(2), CH)])
    expect(signalBridge).not.toHaveBeenCalled()
  })

  it('lot refusé en bloc (pas un tableau trop grand, non authentifié) : aucun signal', async () => {
    authAccess.mockResolvedValueOnce({ error: 'non autorisé', code: 'UNAUTHORIZED' })
    await createRelayedMessagesAction([relayed(mid(1), CH)])
    expect(signalBridge).not.toHaveBeenCalled()
    expect(createRelayedMessage).not.toHaveBeenCalled()
  })
})
