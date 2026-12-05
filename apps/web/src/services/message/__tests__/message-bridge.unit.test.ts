//apps/web/src/services/message/__tests__/message-bridge.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'

const { authAccess, getDeviceKeys, isChannelMember, messageFindMany, messageCreateMany, messageFindUnique, invalidateEvent } =
  vi.hoisted(() => ({
    authAccess: vi.fn(),
    getDeviceKeys: vi.fn(),
    isChannelMember: vi.fn(),
    messageFindMany: vi.fn(),
    messageCreateMany: vi.fn(),
    messageFindUnique: vi.fn(),
    invalidateEvent: vi.fn(),
  }))

vi.mock('server-only', () => ({}))
vi.mock('@/services/auth', () => ({ authAccess }))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    message: {
      findMany: messageFindMany,
      createMany: messageCreateMany,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { getBridgeMessagesAction } from '../actions/message.bridge'
import { createRelayedMessagesAction } from '../actions/message.relayed'
import { createMessage } from '../database/message.mutations'
import { BRIDGE_MAX_CHANNELS, BRIDGE_OVERLAP, BRIDGE_PAGE_SIZE, MESSAGES_PAGE_SIZE } from '../constants'
import { MAX_BACKDATE_MS, MESSAGE } from '../policy'
import { ERROR_CODES } from '@/config'

// Ids : A est l'auteur, H l'hôte du pont (la session)
const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`

// Horloge du test : seule Date est simulée (la signature utilise des minuteries réelles)
const NOW = new Date('2026-12-05T10:00:00.000Z')
const at = (offset: number) => new Date(NOW.getTime() + offset)

// Ligne telle que Prisma la rend avec bridgeSelect
const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: mid(n),
  channelId: CH,
  userId: A,
  content: `message ${n}`,
  createdAt: at(-n * 1000),
  updatedAt: at(n * 1000),
  parentId: null,
  signature: null,
  user: { firstName: 'Ada', lastName: 'Lovelace' },
  ...over,
})

type ChannelResult = {
  channelId: string
  items: Array<{ id: string; signature: string | null }>
  more: boolean
  next: { updatedAt: Date; id?: string }
}

async function run(channels: Array<{ channelId: string; cursor?: { updatedAt: string; id?: string } }>) {
  const res = await getBridgeMessagesAction({ channels })
  if (!('data' in res) || !res.data) throw new Error('lot refusé en bloc')
  return res.data as unknown as Array<ChannelResult | { channelId: string; error: string; code: string }>
}

const firstCall = () => messageFindMany.mock.calls[0]![0]

describe('getBridgeMessagesAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    isChannelMember.mockResolvedValue(true)
    messageFindMany.mockResolvedValue([])
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('refuse sans session', async () => {
    authAccess.mockResolvedValue({ error: 'Non connecté', code: ERROR_CODES.UNAUTHORIZED })
    const res = await getBridgeMessagesAction({ channels: [{ channelId: CH }] })
    expect(res).toEqual({ error: 'Non connecté', code: ERROR_CODES.UNAUTHORIZED })
    expect(messageFindMany).not.toHaveBeenCalled()
  })

  it('refuse un lot invalide (vide, trop de canaux, id ou curseur mal formé)', async () => {
    const tooMany = Array.from({ length: BRIDGE_MAX_CHANNELS + 1 }, () => ({ channelId: CH }))
    const invalid = [
      { channels: [] },
      { channels: tooMany },
      { channels: [{ channelId: 'pas-un-uuid' }] },
      { channels: [{ channelId: CH, cursor: { updatedAt: 'hier' } }] },
      { channels: [{ channelId: CH, cursor: { updatedAt: NOW.toISOString(), id: 'x' } }] },
    ]
    for (const input of invalid) {
      const res = await getBridgeMessagesAction(input as never)
      expect(res).toMatchObject({ code: ERROR_CODES.VALIDATION })
    }
    expect(messageFindMany).not.toHaveBeenCalled()
  })

  it('un canal non membre est refusé sans arrêter les autres', async () => {
    isChannelMember.mockImplementation(async ({ channelId }: { channelId: string }) => channelId === CH)
    messageFindMany.mockResolvedValue([row(1)])

    const [ok, refused] = await run([{ channelId: CH }, { channelId: CH2 }])

    expect(ok).toMatchObject({ channelId: CH, more: false })
    expect(refused).toEqual({ channelId: CH2, ...MESSAGE.ERRORS.NOT_MEMBER })
    expect(messageFindMany).toHaveBeenCalledTimes(1)
    expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH2, userId: H, orgId: ORG })
  })

  it('sans curseur : les 50 derniers messages, du plus ancien au plus récent', async () => {
    // Prisma les rend du plus récent au plus ancien
    messageFindMany.mockResolvedValue([row(3), row(2), row(1)])

    const [result] = (await run([{ channelId: CH }])) as ChannelResult[]

    expect(result!.items.map((m) => m.id)).toEqual([mid(1), mid(2), mid(3)])
    expect(result!.more).toBe(false)
    expect(result!.next).toEqual({ updatedAt: at(-BRIDGE_OVERLAP) })
    expect(firstCall()).toMatchObject({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAGE_SIZE,
    })
    expect(firstCall().where).not.toHaveProperty('updatedAt')
  })

  it("avec curseur : lit par ordre d'arrivée dans une fenêtre de date bornée", async () => {
    const since = at(-60_000)
    await run([{ channelId: CH, cursor: { updatedAt: since.toISOString() } }])

    expect(firstCall()).toMatchObject({
      where: {
        updatedAt: { gte: since },
        createdAt: { gte: new Date(since.getTime() - MAX_BACKDATE_MS) },
      },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: BRIDGE_PAGE_SIZE + 1,
    })
  })

  it('curseur composite : départage les messages arrivés au même instant', async () => {
    const since = at(-60_000)
    await run([{ channelId: CH, cursor: { updatedAt: since.toISOString(), id: mid(9) } }])

    expect(firstCall().where.OR).toEqual([
      { updatedAt: { gt: since } },
      { updatedAt: since, id: { gt: mid(9) } },
    ])
    expect(firstCall().where).not.toHaveProperty('updatedAt')
  })

  it('page pleine : rend 100 messages, more et le curseur du dernier', async () => {
    const rows = Array.from({ length: BRIDGE_PAGE_SIZE + 1 }, (_, i) => row(i + 1))
    messageFindMany.mockResolvedValue(rows)

    const [result] = (await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])) as ChannelResult[]

    expect(result!.items).toHaveLength(BRIDGE_PAGE_SIZE)
    expect(result!.more).toBe(true)
    expect(result!.next).toEqual({ updatedAt: rows[BRIDGE_PAGE_SIZE - 1]!.updatedAt, id: rows[BRIDGE_PAGE_SIZE - 1]!.id })
  })

  it('tout lu : more faux et curseur reculé du chevauchement', async () => {
    messageFindMany.mockResolvedValue([row(1), row(2)])

    const [result] = (await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])) as ChannelResult[]

    expect(result!.more).toBe(false)
    expect(result!.next).toEqual({ updatedAt: at(-BRIDGE_OVERLAP) })
  })

  it("lit dans l'organisation de la session, sans messages supprimés ni sans auteur", async () => {
    await run([{ channelId: CH }])
    await run([{ channelId: CH, cursor: { updatedAt: at(-60_000).toISOString() } }])

    for (const [args] of messageFindMany.mock.calls) {
      expect(args.where).toMatchObject({
        channelId: CH,
        deletedAt: null,
        userId: { not: null },
        channel: { orgId: ORG },
      })
    }
  })

  it('la signature descend en base64, absente en null, sans aucun autre octet brut', async () => {
    const signature = new Uint8Array(64).fill(7)
    messageFindMany.mockResolvedValue([row(2, { signature: null }), row(1, { signature })])

    const [result] = (await run([{ channelId: CH }])) as ChannelResult[]

    expect(result!.items[0]!.signature).toBe(Buffer.from(signature).toString('base64'))
    expect(result!.items[0]!.signature).toHaveLength(88)
    expect(result!.items[1]!.signature).toBeNull()
    expect(Object.keys(firstCall().select).sort()).toEqual(
      ['channelId', 'content', 'createdAt', 'id', 'parentId', 'signature', 'updatedAt', 'user', 'userId'].sort(),
    )
  })

  it("une erreur de lecture sur un canal n'arrête pas les autres", async () => {
    messageFindMany.mockImplementation(async ({ where }: { where: { channelId: string } }) => {
      if (where.channelId === CH) throw new Error('base indisponible')
      return [row(1, { channelId: CH2 })]
    })

    const [failed, ok] = await run([{ channelId: CH }, { channelId: CH2 }])

    expect(failed).toMatchObject({ channelId: CH, code: ERROR_CODES.SERVER })
    expect(ok).toMatchObject({ channelId: CH2, more: false })
  })
})

describe('arrivée : updatedAt posé à l insertion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    isChannelMember.mockResolvedValue(true)
    messageCreateMany.mockResolvedValue({ count: 1 })
    messageFindUnique.mockResolvedValue(null)
    invalidateEvent.mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  // Une date déclarée ancienne mais plausible (R3) : createdAt la garde, updatedAt est l'arrivée
  const declared = at(-3 * 86_400_000)

  it('createMessage', async () => {
    await createMessage({ orgId: ORG, userId: A, id: mid(1), channelId: CH, content: 'x', createdAt: declared, parentId: null })

    const [{ data }] = messageCreateMany.mock.calls[0]!
    expect(data[0]).toMatchObject({ createdAt: declared, updatedAt: NOW })
  })

  it('createRelayedMessage', async () => {
    const priv = ed.utils.randomSecretKey()
    getDeviceKeys.mockResolvedValue([Buffer.from(await ed.getPublicKeyAsync(priv)).toString('base64')])
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })

    const fields = {
      id: mid(2),
      channelId: CH,
      authorId: A,
      content: 'écrit hors ligne',
      parentId: null,
      createdAt: declared.toISOString(),
    }
    const signature = Buffer.from(await ed.signAsync(signingPayload({ v: 1, ...fields }), priv)).toString('base64')

    const res = await createRelayedMessagesAction([{ ...fields, signature }])

    expect(res).toMatchObject({ data: [{ id: mid(2), data: { created: true } }] })
    const [{ data }] = messageCreateMany.mock.calls[0]!
    expect(data[0]).toMatchObject({ createdAt: declared, updatedAt: NOW })
  })
})
