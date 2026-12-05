// src/services/message/__tests__/message-signature.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import * as v from 'valibot'
import { signingPayload } from '@attendancy/chat'

const {
  getDeviceKeys,
  isChannelMember,
  messageCreateMany,
  messageFindFirst,
  messageFindUnique,
  invalidateEvent,
} = vi.hoisted(() => ({
  getDeviceKeys: vi.fn(),
  isChannelMember: vi.fn(),
  messageCreateMany: vi.fn(),
  messageFindFirst: vi.fn(),
  messageFindUnique: vi.fn(),
  invalidateEvent: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
vi.mock('@/services/channel-member/server', () => ({ isChannelMember }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    message: {
      createMany: messageCreateMany,
      findFirst: messageFindFirst,
      findUnique: messageFindUnique,
    },
  },
}))
vi.mock('@/cache/server/graph', () => ({ invalidateEvent }))

import { checkSignature } from '../database/message.signature'
import { createMessage } from '../database/message.mutations'
import { createMessageSchema } from '../validation'
import { MESSAGE } from '../policy'
import { AppError } from '@/utils/server/error'

async function makeKeyPair() {
  const priv = ed.utils.randomSecretKey()
  const pub = await ed.getPublicKeyAsync(priv)
  return {
    priv,
    pubBase64: Buffer.from(pub).toString('base64'),
  }
}

async function signMsg(
  priv: Uint8Array,
  fields: {
    id: string
    channelId: string
    authorId: string
    content: string
    parentId?: string | null
    createdAt: Date
  },
) {
  const payload = signingPayload({
    v: 1,
    id: fields.id,
    channelId: fields.channelId,
    authorId: fields.authorId,
    content: fields.content,
    parentId: fields.parentId ?? null,
    createdAt: fields.createdAt.toISOString(),
  })
  return ed.signAsync(payload, priv)
}

// MESSAGE est figé au typage (as const) mais modifiable à l'exécution : les cas
// « signature obligatoire » basculent l'interrupteur, et afterEach le remet à false.
const setSignatureRequired = (value: boolean) => {
  ;(MESSAGE as { SIGNATURE_REQUIRED: boolean }).SIGNATURE_REQUIRED = value
}

describe('message signature verification', () => {
  const userId = '11111111-1111-4111-8111-111111111111'
  const otherUserId = '22222222-2222-4222-8222-222222222222'
  const channelId = '33333333-3333-4333-8333-333333333333'
  const messageId = '44444444-4444-4444-8444-444444444444'
  const orgId = '55555555-5555-4555-8555-555555555555'
  const parentId = '66666666-6666-4666-8666-666666666666'

  beforeEach(() => {
    vi.clearAllMocks()
    invalidateEvent.mockResolvedValue(undefined)
    // Par défaut la session est membre du canal : les cas ci-dessous testent la signature
    isChannelMember.mockResolvedValue(true)
  })

  afterEach(() => setSignatureRequired(false))

  describe('checkSignature', () => {
    it('accepte une signature valide de l auteur', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Bonjour le canal',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Bonjour le canal',
        createdAt,
        signature,
      })

      expect(refusal).toBeNull()
      expect(getDeviceKeys).toHaveBeenCalledWith(userId)
    })

    it('accepte si l une des clés non révoquées de l auteur correspond', async () => {
      const otherDevice = await makeKeyPair()
      const signingDevice = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(signingDevice.priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Multi-appareil',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([otherDevice.pubBase64, signingDevice.pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Multi-appareil',
        createdAt,
        signature,
      })

      expect(refusal).toBeNull()
    })

    it('refuse un mauvais auteur (signature valide pour un autre userId)', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      // Signé avec authorId = userId, mais vérifié côté serveur avec userId = otherUserId
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Usurpation',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId: otherUserId,
        content: 'Usurpation',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
    })

    it('refuse si la signature vient d une autre clé privée', async () => {
      const attacker = await makeKeyPair()
      const victim = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(attacker.priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Falsifié',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([victim.pubBase64])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Falsifié',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
    })

    it('retourne SIGNATURE_KEY_UNKNOWN si l auteur n a aucune clé enregistrée', async () => {
      const { priv } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Sans clé en base',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([])

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Sans clé en base',
        createdAt,
        signature,
      })

      expect(refusal).toBe('SIGNATURE_KEY_UNKNOWN')
    })

    it('refuse une signature fournie sans date déclarée (createdAt absent)', async () => {
      const { priv } = await makeKeyPair()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Sans date',
        createdAt: new Date(),
      })

      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Sans date',
        signature,
      })

      expect(refusal).toBe('SIGNATURE_INVALID')
      expect(getDeviceKeys).not.toHaveBeenCalled()
    })

    it('accepte un message non signé pendant la transition (SIGNATURE_REQUIRED = false)', async () => {
      const refusal = await checkSignature({
        id: messageId,
        channelId,
        userId,
        content: 'Message web non signé',
        createdAt: new Date(),
      })

      expect(refusal).toBeNull()
      expect(getDeviceKeys).not.toHaveBeenCalled()
    })

    describe('altération d un champ signé', () => {
      // Date fixe : l'altération de date vaut une milliseconde, sans dépendre de l'horloge
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const original = {
        id: messageId,
        channelId,
        userId,
        content: 'Contenu d’origine',
        parentId: parentId as string | null,
        createdAt,
      }

      // Chaque champ couvert par la signature : le modifier après coup doit invalider
      const tampered: Array<[string, Partial<typeof original>]> = [
        ['le contenu', { content: 'Contenu altéré' }],
        ['le parent', { parentId: '77777777-7777-4777-8777-777777777777' }],
        ['le parent retiré', { parentId: null }],
        ['la date', { createdAt: new Date(createdAt.getTime() + 1) }],
        ['l id', { id: '88888888-8888-4888-8888-888888888888' }],
        ['le canal', { channelId: '99999999-9999-4999-8999-999999999999' }],
      ]

      it('accepte le message intact (témoin des cas suivants)', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...original, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        expect(await checkSignature({ ...original, signature })).toBeNull()
      })

      it.each(tampered)('refuse quand %s est altéré', async (_field, change) => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...original, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        const refusal = await checkSignature({ ...original, ...change, signature })

        expect(refusal).toBe('SIGNATURE_INVALID')
      })

      it('traite un parent absent comme un parent null', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const root = { ...original, parentId: null }
        const signature = await signMsg(priv, { ...root, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        const { parentId: _omitted, ...withoutParent } = root

        expect(await checkSignature({ ...withoutParent, signature })).toBeNull()
      })
    })

    describe('clé ou signature mal formée', () => {
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const fields = { id: messageId, channelId, userId, content: 'Message', createdAt }

      it('refuse sans exception quand la clé enregistrée est mal formée', async () => {
        const { priv } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        // Pas du base64, vide, trop courte : aucune ne doit faire lever checkSignature
        getDeviceKeys.mockResolvedValue(['pas-une-clé!', '', Buffer.from([1, 2, 3]).toString('base64')])

        await expect(checkSignature({ ...fields, signature })).resolves.toBe('SIGNATURE_INVALID')
      })

      it('une clé mal formée ne masque pas la bonne clé qui la suit', async () => {
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        getDeviceKeys.mockResolvedValue(['pas-une-clé!', pubBase64])

        await expect(checkSignature({ ...fields, signature })).resolves.toBeNull()
      })

      it('refuse sans exception une signature de longueur inattendue', async () => {
        const { pubBase64 } = await makeKeyPair()
        getDeviceKeys.mockResolvedValue([pubBase64])

        await expect(
          checkSignature({ ...fields, signature: new Uint8Array(10) }),
        ).resolves.toBe('SIGNATURE_INVALID')
      })
    })

    describe('SIGNATURE_REQUIRED = true', () => {
      const createdAt = new Date('2026-12-05T10:00:00.000Z')
      const fields = { id: messageId, channelId, userId, content: 'Message', createdAt }

      it('refuse un message sans signature (SIGNATURE_MISSING)', async () => {
        setSignatureRequired(true)

        const refusal = await checkSignature(fields)

        expect(refusal).toBe('SIGNATURE_MISSING')
        expect(getDeviceKeys).not.toHaveBeenCalled()
      })

      it('accepte toujours un message correctement signé', async () => {
        setSignatureRequired(true)
        const { priv, pubBase64 } = await makeKeyPair()
        const signature = await signMsg(priv, { ...fields, authorId: userId })
        getDeviceKeys.mockResolvedValue([pubBase64])

        expect(await checkSignature({ ...fields, signature })).toBeNull()
      })

      it('createMessage refuse un nouveau message non signé, sans rien écrire', async () => {
        setSignatureRequired(true)
        messageFindFirst.mockResolvedValue(null)

        await expect(createMessage({ ...fields, orgId })).rejects.toMatchObject({
          constructor: AppError,
          message: MESSAGE.ERRORS.SIGNATURE_MISSING.error,
          code: MESSAGE.ERRORS.SIGNATURE_MISSING.code,
        })
        expect(messageCreateMany).not.toHaveBeenCalled()
      })

      it('createMessage laisse passer le rejeu d un message non signé déjà enregistré', async () => {
        setSignatureRequired(true)
        messageFindFirst.mockResolvedValue({ createdAt })

        const res = await createMessage({ ...fields, orgId })

        expect(res).toEqual({ id: messageId, created: false, createdAt })
        expect(messageCreateMany).not.toHaveBeenCalled()
      })
    })

    describe('option required (messages relayés)', () => {
      it('impose la signature même quand SIGNATURE_REQUIRED est à false', async () => {
        const fields = { id: messageId, channelId, userId, content: 'Message', createdAt: new Date() }

        expect(MESSAGE.SIGNATURE_REQUIRED).toBe(false)
        await expect(checkSignature(fields)).resolves.toBeNull()
        await expect(checkSignature(fields, { required: true })).resolves.toBe('SIGNATURE_MISSING')
        expect(getDeviceKeys).not.toHaveBeenCalled()
      })
    })
  })

  describe('createMessage — appartenance au canal', () => {
    const fields = { id: messageId, channelId, userId, content: 'Message', createdAt: new Date() }

    it('vérifie l appartenance de la session dans l organisation de la session', async () => {
      messageCreateMany.mockResolvedValue({ count: 1 })

      await createMessage({ ...fields, orgId })

      expect(isChannelMember).toHaveBeenCalledWith({ channelId, userId, orgId })
    })

    it('refuse un non-membre (NOT_MEMBER), sans rien écrire', async () => {
      isChannelMember.mockResolvedValue(false)
      messageFindFirst.mockResolvedValue(null)

      await expect(createMessage({ ...fields, orgId })).rejects.toMatchObject({
        constructor: AppError,
        message: MESSAGE.ERRORS.NOT_MEMBER.error,
        code: MESSAGE.ERRORS.NOT_MEMBER.code,
      })
      expect(getDeviceKeys).not.toHaveBeenCalled()
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('laisse passer le rejeu d un message déjà enregistré même si l auteur a quitté le canal', async () => {
      isChannelMember.mockResolvedValue(false)
      messageFindFirst.mockResolvedValue({ createdAt: fields.createdAt })

      const res = await createMessage({ ...fields, orgId })

      expect(res).toEqual({ id: messageId, created: false, createdAt: fields.createdAt })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })
  })

  describe('createMessage — rejeu après révocation', () => {
    it('laisse passer un rejeu déjà enregistré même si l appareil a été révoqué depuis', async () => {
      const { priv } = await makeKeyPair()
      const originalCreatedAt = new Date(Date.now() - 60_000)
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Message déjà synchronisé',
        createdAt: originalCreatedAt,
      })
      // Appareil révoqué -> plus aucune clé active en base
      getDeviceKeys.mockResolvedValue([])
      // Mais le message existe déjà en base pour cet auteur/canal
      messageFindFirst.mockResolvedValue({ createdAt: originalCreatedAt })

      const res = await createMessage({
        id: messageId,
        channelId,
        userId,
        orgId,
        content: 'Message déjà synchronisé',
        createdAt: originalCreatedAt,
        signature,
      })

      expect(res).toEqual({
        id: messageId,
        created: false,
        createdAt: originalCreatedAt,
      })
      expect(messageCreateMany).not.toHaveBeenCalled()
      expect(invalidateEvent).not.toHaveBeenCalled()
    })

    it('refuse un nouveau message si l appareil a été révoqué (aucune clé active)', async () => {
      const { priv } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Nouveau message après révocation',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([])
      messageFindFirst.mockResolvedValue(null)

      await expect(
        createMessage({
          id: messageId,
          channelId,
          userId,
          orgId,
          content: 'Nouveau message après révocation',
          createdAt,
          signature,
        }),
      ).rejects.toMatchObject({
        constructor: AppError,
        message: MESSAGE.ERRORS.SIGNATURE_KEY_UNKNOWN.error,
        code: MESSAGE.ERRORS.SIGNATURE_KEY_UNKNOWN.code,
      })
      expect(messageCreateMany).not.toHaveBeenCalled()
    })

    it('stocke la signature vérifiée pour un nouveau message valide', async () => {
      const { priv, pubBase64 } = await makeKeyPair()
      const createdAt = new Date()
      const signature = await signMsg(priv, {
        id: messageId,
        channelId,
        authorId: userId,
        content: 'Message signé',
        createdAt,
      })
      getDeviceKeys.mockResolvedValue([pubBase64])
      messageCreateMany.mockResolvedValue({ count: 1 })

      const res = await createMessage({
        id: messageId,
        channelId,
        userId,
        orgId,
        content: 'Message signé',
        createdAt,
        signature,
      })

      expect(res).toEqual({
        id: messageId,
        created: true,
        createdAt,
      })
      expect(messageCreateMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ id: messageId, signature })],
        skipDuplicates: true,
      })
      expect(invalidateEvent).toHaveBeenCalledWith('MESSAGE_CREATED', orgId, channelId)
    })
  })

  describe('createMessageSchema', () => {
    it('décode une signature Ed25519 base64 (88 car.) en Uint8Array de 64 octets', () => {
      const rawSig = new Uint8Array(64).fill(7)
      const sigBase64 = Buffer.from(rawSig).toString('base64')
      expect(sigBase64).toHaveLength(88)

      const parsed = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        createdAt: new Date().toISOString(),
        signature: sigBase64,
      })

      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.output.signature).toBeInstanceOf(Uint8Array)
        expect(parsed.output.signature).toHaveLength(64)
        expect(Array.from(parsed.output.signature!)).toEqual(Array.from(rawSig))
      }
    })

    it('rejette une signature de longueur invalide ou non base64', () => {
      const tooShort = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        signature: 'abc',
      })
      expect(tooShort.success).toBe(false)

      const badChars = v.safeParse(createMessageSchema, {
        id: messageId,
        channelId,
        content: 'Salut',
        signature: '!'.repeat(88),
      })
      expect(badChars.success).toBe(false)
    })
  })
})
