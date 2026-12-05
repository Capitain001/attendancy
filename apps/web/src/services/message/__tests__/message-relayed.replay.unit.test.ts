import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authAccess, getDeviceKeys, isChannelMember, messageCreateMany, messageFindUnique, invalidateEvent } =
  vi.hoisted(() => ({
    authAccess: vi.fn(),
    getDeviceKeys: vi.fn(),
    isChannelMember: vi.fn(),
    messageCreateMany: vi.fn(),
    messageFindUnique: vi.fn(),
    invalidateEvent: vi.fn(),
  }))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: { message: { createMany: messageCreateMany, findUnique: messageFindUnique } },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { createRelayedMessagesAction } from '../actions/message.relayed'

const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const ORG = '66666666-6666-4666-8666-666666666666'
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'

// Signature de la bonne forme (64 octets en base64) mais SANS valeur : si le serveur la vérifiait,
// le message serait refusé. Un rejeu ne doit donc jamais la vérifier.
const FAKE_SIGNATURE = `${'A'.repeat(86)}==`

const ORIGINAL = new Date('2026-12-01T10:00:00.000Z')

describe('createRelayedMessage : un rejeu est cherché avant tout contrôle', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    // Le message existe déjà : même auteur, même canal, même parent
    messageFindUnique.mockResolvedValue({
      id: ID,
      channelId: CH,
      parentId: null,
      deletedAt: null,
      createdAt: ORIGINAL,
      user: { id: A },
    })
  })

  it("répond created: false sans contrôler l'appartenance, les clés ni la signature, ni écrire", async () => {
    const res = await createRelayedMessagesAction([
      {
        id: ID,
        channelId: CH,
        authorId: A,
        content: 'Déjà enregistré',
        parentId: null,
        createdAt: ORIGINAL.toISOString(),
        signature: FAKE_SIGNATURE,
      },
    ])

    expect(res).toEqual({ data: [{ id: ID, data: { id: ID, created: false, createdAt: ORIGINAL } }] })
    expect(isChannelMember).not.toHaveBeenCalled()
    expect(getDeviceKeys).not.toHaveBeenCalled()
    expect(messageCreateMany).not.toHaveBeenCalled()
    expect(invalidateEvent).not.toHaveBeenCalled()
  })
})
