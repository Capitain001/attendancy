// src/services/message/__tests__/message-relayed.unit.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import { signingPayload } from '@attendancy/chat'

const {
  authAccess,
  getDeviceKeys,
  isChannelMember,
  messageCreateMany,
  messageFindUnique,
  invalidateEvent,
} = vi.hoisted(() => ({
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
  prisma: {
    message: {
      createMany: messageCreateMany,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { createRelayedMessagesAction } from '../actions/message.relayed'
import { checkSignature } from '../database/message.signature'
import { MAX_RELAYED_BATCH } from '../validation'
import { MESSAGE } from '../policy'
import { ERROR_CODES } from '@/config'

// Ids : A est l'auteur, H l'hôte du pont (l'envoyeur, celui de la session), B un tiers
const A = '11111111-1111-4111-8111-111111111111'
const H = '22222222-2222-4222-8222-222222222222'
const B = '33333333-3333-4333-8333-333333333333'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'
const mid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`

// Base simulée : une ligne porte tout ce que lisent le contrôle du parent et la détection de rejeu
type Row = {
  id: string
  channelId: string
  parentId: string | null
  deletedAt: Date | null
  createdAt: Date
  user: { id: string } | null
}
const rows = new Map<string, Row>()
const members = new Set<string>()
const keys = new Map<string, string[]>()
const memberKey = (channelId: string, userId: string) => `${channelId}:${userId}`

async function makeKeyPair() {
  const priv = ed.utils.randomSecretKey()
  const pub = await ed.getPublicKeyAsync(priv)
  return { priv, pubBase64: Buffer.from(pub).toString('base64') }
}

let author: Awaited<ReturnType<typeof makeKeyPair>>
let host: Awaited<ReturnType<typeof makeKeyPair>>

// Message tel que le pont l'envoie : la signature est celle de l'AUTEUR (ou d'un autre signeur
// quand le cas teste une usurpation).
async function message(
  o: {
    id?: string
    channelId?: string
    parentId?: string | null
    content?: string
    createdAt?: string
    signer?: Uint8Array
  } = {},
) {
  const fields = {
    id: o.id ?? mid(1),
    channelId: o.channelId ?? CH,
    authorId: A,
    content: o.content ?? 'Bonjour depuis le LAN',
    parentId: o.parentId ?? null,
    createdAt: o.createdAt ?? new Date(Date.now() - 60_000).toISOString(),
  }
  const payload = signingPayload({ v: 1, ...fields })
  const signature = Buffer.from(await ed.signAsync(payload, o.signer ?? author.priv)).toString('base64')
  return { ...fields, signature }
}

// Résultats message par message d'un lot accepté
async function run(batch: unknown[]) {
  const res = await createRelayedMessagesAction(batch)
  if (!('data' in res) || !res.data) {
    throw new Error(`lot refusé en bloc : ${'error' in res ? res.error : 'réponse vide'}`)
  }
  return res.data
}

const refused = (id: string, refusal: keyof typeof MESSAGE.ERRORS) => ({
  id,
  error: MESSAGE.ERRORS[refusal].error,
  code: MESSAGE.ERRORS[refusal].code,
})

const createdOk = (id: string) => ({ id, data: expect.objectContaining({ id, created: true }) })

describe('createRelayedMessagesAction', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    rows.clear()
    members.clear()
    keys.clear()
    author = await makeKeyPair()
    host = await makeKeyPair()
    keys.set(A, [author.pubBase64])
    keys.set(H, [host.pubBase64])
    members.add(memberKey(CH, A))
    members.add(memberKey(CH, H))

    // La session est celle de l'hôte (l'envoyeur), jamais celle de l'auteur
    authAccess.mockResolvedValue({ data: { user: { id: H }, orgId: ORG } })
    getDeviceKeys.mockImplementation(async (userId: string) => keys.get(userId) ?? [])
    isChannelMember.mockImplementation(
      async ({ channelId, userId }: { channelId: string; userId: string }) =>
        members.has(memberKey(channelId, userId)),
    )
    messageFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null)
    // Modélise skipDuplicates : un id déjà pris n'insère rien
    messageCreateMany.mockImplementation(async ({ data }: { data: Array<Record<string, unknown>> }) => {
      const [row] = data as Array<{ id: string; channelId: string; parentId: string | null; createdAt: Date; userId: string }>
      if (rows.has(row!.id)) return { count: 0 }
      rows.set(row!.id, {
        id: row!.id,
        channelId: row!.channelId,
        parentId: row!.parentId ?? null,
        deletedAt: null,
        createdAt: row!.createdAt,
        user: { id: row!.userId },
      })
      return { count: 1 }
    })
    invalidateEvent.mockResolvedValue(undefined)
  })

  describe('auteur et envoyeur', () => {
    it('enregistre sous l auteur le message relayé par l hôte', async () => {
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual({ id: msg.id, data: { id: msg.id, created: true, createdAt: expect.any(Date) } })
      expect(messageCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ id: msg.id, userId: A, channelId: CH, content: msg.content })],
        skipDuplicates: true,
      })
      expect(invalidateEvent).toHaveBeenCalledWith('MESSAGE_CREATED', ORG, CH)
    })

    it('ne transmet jamais authorId ni uploaderId à Prisma', async () => {
      await run([await message()])

      const row = messageCreateMany.mock.calls[0]![0].data[0]
      expect(Object.keys(row).sort()).toEqual([
        'channelId',
        'content',
        'createdAt',
        'id',
        'parentId',
        'signature',
        'updatedAt',
        'userId',
      ])
    })

    it('refuse une signature faite par l hôte au nom de l auteur', async () => {
      const msg = await message({ signer: host.priv })

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'SIGNATURE_INVALID'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse un auteur non membre du canal', async () => {
      members.delete(memberKey(CH, A))
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'NOT_MEMBER'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse un envoyeur non membre du canal', async () => {
      members.delete(memberKey(CH, H))
      const msg = await message()

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'NOT_MEMBER'))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('vérifie l appartenance dans l organisation de la session de l envoyeur', async () => {
      await run([await message()])

      expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH, userId: A, orgId: ORG })
      expect(isChannelMember).toHaveBeenCalledWith({ channelId: CH, userId: H, orgId: ORG })
    })
  })

  describe('signature obligatoire', () => {
    it('refuse un message sans signature, même avec SIGNATURE_REQUIRED à false', async () => {
      expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
      const { signature: _signature, ...unsigned } = await message()

      const [result] = await run([unsigned])

      expect(result).toEqual(expect.objectContaining({ id: unsigned.id, code: ERROR_CODES.VALIDATION }))
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('checkSignature exige la signature quand required est demandé, interrupteur à false', async () => {
      const fields = { id: mid(1), channelId: CH, userId: A, content: 'Message', createdAt: new Date() }

      expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
      await expect(checkSignature(fields, { required: true })).resolves.toBe('SIGNATURE_MISSING')
    })
  })

  describe('insertion idempotente par id', () => {
    it('un rejeu identique réussit avec created: false et la date d origine', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(invalidateEvent).toHaveBeenCalledTimes(1)
    })

    // Un id déjà pris par un autre auteur, canal ou parent n'est pas un rejeu : c'est un conflit
    const conflicts: Array<[string, Partial<Row>]> = [
      ['un autre auteur', { user: { id: B } }],
      ['un autre canal', { channelId: CH2 }],
      ['un autre parent', { parentId: mid(9) }],
    ]

    it.each(conflicts)('refuse en conflit un id déjà pris par %s', async (_label, existing) => {
      const msg = await message()
      rows.set(msg.id, {
        id: msg.id,
        channelId: CH,
        parentId: null,
        deletedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        user: { id: A },
        ...existing,
      })

      const [result] = await run([msg])

      expect(result).toEqual(refused(msg.id, 'ID_TAKEN'))
      expect(invalidateEvent).not.toHaveBeenCalled()
    })

    it('accepte le rejeu d un message déjà enregistré même si l appareil de l auteur a été révoqué', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt
      keys.set(A, [])

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(messageCreateMany).toHaveBeenCalledTimes(1)
    })

    it('accepte le rejeu d un message déjà enregistré même si l auteur a quitté le canal', async () => {
      const msg = await message()
      const [first] = await run([msg])
      const original = (first as { data: { createdAt: Date } }).data.createdAt
      members.delete(memberKey(CH, A))

      const [second] = await run([msg])

      expect(second).toEqual({ id: msg.id, data: { id: msg.id, created: false, createdAt: original } })
      expect(messageCreateMany).toHaveBeenCalledTimes(1)
    })
  })

  describe('R3 : date déclarée', () => {
    it('accepte un message de plus de 7 jours (signé sur sa date déclarée) mais le date de sa synchronisation', async () => {
      const old = new Date(Date.now() - 10 * 86_400_000).toISOString()
      const msg = await message({ createdAt: old })

      const [result] = await run([msg])

      expect(result).toEqual(createdOk(msg.id))
      const stored = messageCreateMany.mock.calls[0]![0].data[0].createdAt as Date
      expect(Date.now() - stored.getTime()).toBeLessThan(5_000)
    })
  })

  describe('lot', () => {
    it('un refus n arrête pas le lot : chaque message a son résultat', async () => {
      const bad = await message({ id: mid(1), signer: host.priv })
      const good = await message({ id: mid(2) })

      const results = await run([bad, good])

      expect(results).toEqual([refused(mid(1), 'SIGNATURE_INVALID'), createdOk(mid(2))])
    })

    it('un message mal formé a son propre résultat, avec son id quand il en a un', async () => {
      const good = await message({ id: mid(2) })

      const results = await run([{ id: mid(1), content: 'incomplet' }, 42, good])

      expect(results[0]).toEqual(expect.objectContaining({ id: mid(1), code: ERROR_CODES.VALIDATION }))
      expect(results[1]).toEqual(expect.objectContaining({ id: null, code: ERROR_CODES.VALIDATION }))
      expect(results[2]).toEqual(createdOk(mid(2)))
    })

    it('traite le lot dans l ordre : le parent relayé dans le même lot précède sa réponse', async () => {
      const parent = await message({ id: mid(1) })
      const reply = await message({ id: mid(2), parentId: mid(1) })

      const results = await run([parent, reply])

      expect(results).toEqual([createdOk(mid(1)), createdOk(mid(2))])
    })

    it('une réponse placée avant son parent revient en PARENT_MISSING (rejouable)', async () => {
      const parent = await message({ id: mid(1) })
      const reply = await message({ id: mid(2), parentId: mid(1) })

      const results = await run([reply, parent])

      expect(results).toEqual([refused(mid(2), 'PARENT_MISSING'), createdOk(mid(1))])
      expect(MESSAGE.RETRYABLE_CODES).toContain(MESSAGE.ERRORS.PARENT_MISSING.code)
    })

    it('refuse en bloc un lot de plus de MAX_RELAYED_BATCH messages', async () => {
      const res = await createRelayedMessagesAction(Array.from({ length: MAX_RELAYED_BATCH + 1 }, () => ({})))

      expect(res).toEqual({ error: expect.any(String), code: ERROR_CODES.VALIDATION })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('refuse en bloc une entrée qui n est pas un tableau', async () => {
      const res = await createRelayedMessagesAction({} as never)

      expect(res).toEqual({ error: expect.any(String), code: ERROR_CODES.VALIDATION })
    })

    it('ne traite rien sans session valide', async () => {
      authAccess.mockResolvedValueOnce({ error: 'Non authentifié', code: ERROR_CODES.UNAUTHORIZED })

      const res = await createRelayedMessagesAction([await message()])

      expect(res).toEqual({ error: 'Non authentifié', code: ERROR_CODES.UNAUTHORIZED })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })
  })
})
