Voici le lot 1 : A et B sont deux nouveaux fichiers, C est le fichier existant complété (je n'ai rien ajouté, tout l'existant est conservé tel quel). Je n'ai lancé aucun test ni build.

```ts
//packages\chat\tests\signature.test.ts
import { describe, expect, it, vi } from 'vitest'
import { signEnvelope, signingPayload, type SignedFields, type Signer } from '../src/signature'
import type { Envelope } from '../src/types'

const ID = '11111111-1111-4111-8111-111111111111'
const CHANNEL = '22222222-2222-4222-8222-222222222222'
const AUTHOR = '33333333-3333-4333-8333-333333333333'
const PARENT = '44444444-4444-4444-8444-444444444444'
const CREATED_AT = '2026-12-05T10:00:00.000Z'

const base: SignedFields = {
  v: 1,
  id: ID,
  channelId: CHANNEL,
  authorId: AUTHOR,
  content: 'bonjour',
  parentId: null,
  createdAt: CREATED_AT,
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
// Comparaison octet par octet, lisible quand elle échoue
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

describe('signingPayload : format canonique', () => {
  it('produit le tableau JSON à ordre fixe, avec l’étiquette attendancy-msg-v1', () => {
    // Littéral écrit à la main : il ne dépend pas de l’implémentation testée
    const expected = `["attendancy-msg-v1",1,"${ID}","${CHANNEL}","${AUTHOR}","bonjour",null,"${CREATED_AT}"]`
    expect(decode(signingPayload(base))).toBe(expected)
  })

  it('met le parent à sa place quand il existe', () => {
    const expected = `["attendancy-msg-v1",1,"${ID}","${CHANNEL}","${AUTHOR}","bonjour","${PARENT}","${CREATED_AT}"]`
    expect(decode(signingPayload({ ...base, parentId: PARENT }))).toBe(expected)
  })

  it('donne les mêmes octets pour un parentId absent, undefined ou null', () => {
    const { parentId: _omitted, ...withoutParent } = base
    const absent = hex(signingPayload(withoutParent))
    expect(hex(signingPayload({ ...base, parentId: undefined }))).toBe(absent)
    expect(hex(signingPayload({ ...base, parentId: null }))).toBe(absent)
  })

  it('préserve Unicode, guillemets, sauts de ligne et émoji après décodage UTF-8', () => {
    const content = 'Café « test » "guillemets"\nligne 2\t\\ 😀 日本語'
    const decoded = JSON.parse(decode(signingPayload({ ...base, content }))) as unknown[]
    expect(decoded[5]).toBe(content)
  })
})

describe('signingPayload : champs couverts', () => {
  it('ignore authorName et sig', () => {
    const envelope: Envelope = { ...base, authorName: 'Alice', sig: 'une-signature' }
    const other: Envelope = { ...base, authorName: 'Bob', sig: null }
    expect(hex(signingPayload(envelope))).toBe(hex(signingPayload(base)))
    expect(hex(signingPayload(other))).toBe(hex(signingPayload(base)))
  })

  // Chaque champ signé doit changer les octets : sinon on pourrait l’altérer sans invalider la signature
  const changes: Array<[string, Partial<SignedFields>]> = [
    ['v', { v: 2 as unknown as 1 }],
    ['id', { id: '55555555-5555-4555-8555-555555555555' }],
    ['channelId', { channelId: '66666666-6666-4666-8666-666666666666' }],
    ['authorId', { authorId: '77777777-7777-4777-8777-777777777777' }],
    ['content', { content: 'bonjour !' }],
    ['parentId', { parentId: PARENT }],
    ['createdAt', { createdAt: '2026-12-05T10:00:00.001Z' }],
  ]

  it.each(changes)('changer %s change les octets', (_field, change) => {
    expect(hex(signingPayload({ ...base, ...change }))).not.toBe(hex(signingPayload(base)))
  })

  it('l’ordre est fixe : échanger deux valeurs change les octets', () => {
    const swapped = { ...base, id: CHANNEL, channelId: ID }
    expect(hex(signingPayload(swapped))).not.toBe(hex(signingPayload(base)))
  })
})

describe('signEnvelope', () => {
  it('passe exactement les octets du payload au signeur et renvoie sa chaîne', async () => {
    const sign = vi.fn<Signer>(async () => 'SIGNATURE')

    const result = await signEnvelope(sign, base)

    expect(result).toBe('SIGNATURE')
    expect(sign).toHaveBeenCalledTimes(1)
    expect(hex(sign.mock.calls[0]![0])).toBe(hex(signingPayload(base)))
  })
})
```

```ts
//packages\chat\tests\engine.sign.test.ts
import { describe, expect, it } from 'vitest'
import { createChatSync, type ChatTransport } from '../src/engine'
import { createInbox } from '../src/inbox'
import { createOutbox } from '../src/outbox'
import { memoryStore } from '../src/store'
import type { Signer } from '../src/signature'
import type { Envelope, OutboxItem } from '../src/types'

const C1 = '11111111-1111-4111-8111-111111111111'
const P1 = '22222222-2222-4222-8222-222222222222'
const P2 = '33333333-3333-4333-8333-333333333333'
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

// Horloge du test : démarre à une date fixe, avance d'une seconde par appel (l'unité est celle de Date).
const START = Date.parse('2026-12-05T10:00:00.000Z')

// Signeur de test : la « signature » est le payload décodé, préfixé. On relit donc dans la
// signature les champs réellement signés (auteur, parent, date...), sans clé réelle.
const PREFIX = 'sig:'
const fakeSigner: Signer = async (payload) => PREFIX + new TextDecoder().decode(payload)

// Positions dans le tableau signé : [étiquette, v, id, channelId, authorId, content, parentId, createdAt]
const AT = { id: 2, authorId: 4, content: 5, parentId: 6, createdAt: 7 }
const signedFields = (sig: string) => JSON.parse(sig.slice(PREFIX.length)) as unknown[]

function setup({ sign, transports }: { sign?: Signer; transports?: ChatTransport[] } = {}) {
  const outbox = createOutbox({ store: memoryStore<OutboxItem>(), userId: 'u1' })
  let tick = 0
  let next = 0
  const sync = createChatSync({
    userId: 'u1',
    outbox,
    inbox: createInbox({ store: memoryStore() }),
    transports,
    sign,
    now: () => new Date(START + tick++ * 1000),
    newId: () => uid(++next),
    sendTimeoutMs: 50,
    // Hors ligne : les messages restent dans l'outbox, c'est ce qu'on inspecte
    sendToServer: async () => {
      throw new TypeError('offline')
    },
  })
  return { sync, outbox }
}

function connectedTransport() {
  const sent: Envelope[] = []
  const transport: ChatTransport = {
    name: 'fake',
    start() {},
    stop() {},
    status: () => 'connected',
    async send(env) {
      sent.push(env)
    },
    onReceive: () => () => {},
    onStatus: () => () => {},
  }
  return { transport, sent }
}

describe('engine : signature à l’envoi', () => {
  it('signe avant la mise en file, avec le userId du moteur', async () => {
    const { sync, outbox } = setup({ sign: fakeSigner })

    const item = await sync.send({ channelId: C1, content: '  bonjour  ', parentId: P1 })

    const [queued] = await outbox.list()
    expect(queued?.sig).toBe(item?.sig)
    const fields = signedFields(queued!.sig!)
    expect(fields[AT.id]).toBe(uid(1))
    expect(fields[AT.authorId]).toBe('u1')
    expect(fields[AT.content]).toBe('bonjour') // le contenu signé est celui, nettoyé, qui est envoyé
    expect(fields[AT.parentId]).toBe(P1)
    expect(fields[AT.createdAt]).toBe(queued!.createdAt)
  })

  it('laisse sig à null sans signeur', async () => {
    const { sync, outbox } = setup()

    await sync.send({ channelId: C1, content: 'bonjour' })

    const [queued] = await outbox.list()
    expect(queued?.sig).toBeNull()
  })

  it('rejette send() quand le signeur échoue, et laisse l’outbox vide', async () => {
    const failing: Signer = async () => {
      throw new Error('clé indisponible')
    }
    const { sync, outbox } = setup({ sign: failing })

    await expect(sync.send({ channelId: C1, content: 'bonjour' })).rejects.toThrow('clé indisponible')

    expect(await outbox.list()).toEqual([])
  })

  it('transmet l’enveloppe signée au transport', async () => {
    const { transport, sent } = connectedTransport()
    const { sync } = setup({ sign: fakeSigner, transports: [transport] })

    const item = await sync.send({ channelId: C1, content: 'bonjour' })
    await new Promise((r) => setTimeout(r, 20))

    expect(sent).toHaveLength(1)
    expect(sent[0]?.authorId).toBe('u1')
    expect(sent[0]?.sig).toBe(item?.sig)
    expect(sent[0]?.sig).toMatch(/^sig:/)
  })
})

describe('engine : signature au retry', () => {
  it('re-signe avec le nouveau parent, id et createdAt inchangés', async () => {
    const { sync, outbox } = setup({ sign: fakeSigner })
    const item = await sync.send({ channelId: C1, content: 'bonjour', parentId: P1 })
    await outbox.markFailed(item!.id, 'Message parent introuvable')

    await sync.retry(item!.id, { parentId: P2 })

    const [retried] = await outbox.list()
    expect(retried?.id).toBe(item?.id)
    expect(retried?.createdAt).toBe(item?.createdAt)
    expect(retried?.parentId).toBe(P2)
    expect(retried?.sig).not.toBe(item?.sig)
    const fields = signedFields(retried!.sig!)
    expect(fields[AT.id]).toBe(item?.id)
    expect(fields[AT.parentId]).toBe(P2)
    expect(fields[AT.createdAt]).toBe(item?.createdAt)
  })

  it('garde la signature d’origine quand rien ne change', async () => {
    const { sync, outbox } = setup({ sign: fakeSigner })
    const item = await sync.send({ channelId: C1, content: 'bonjour', parentId: P1 })
    await outbox.markFailed(item!.id, 'Réseau')

    await sync.retry(item!.id)

    const [retried] = await outbox.list()
    expect(retried?.sig).toBe(item?.sig)
    expect(retried?.parentId).toBe(P1)
  })

  it('sans signeur, un retry avec nouveau parent garde sig à null', async () => {
    const { sync, outbox } = setup()
    const item = await sync.send({ channelId: C1, content: 'bonjour', parentId: P1 })
    await outbox.markFailed(item!.id, 'Message parent introuvable')

    await sync.retry(item!.id, { parentId: P2 })

    const [retried] = await outbox.list()
    expect(retried?.parentId).toBe(P2)
    expect(retried?.sig).toBeNull()
  })
})
```

```ts
// src/services/message/__tests__/message-signature.unit.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as ed from '@noble/ed25519'
import * as v from 'valibot'
import { signingPayload } from '@attendancy/chat'

const {
  getDeviceKeys,
  messageCreateMany,
  messageFindFirst,
  messageFindUnique,
  invalidateEvent,
} = vi.hoisted(() => ({
  getDeviceKeys: vi.fn(),
  messageCreateMany: vi.fn(),
  messageFindFirst: vi.fn(),
  messageFindUnique: vi.fn(),
  invalidateEvent: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/services/device/server', () => ({ getDeviceKeys }))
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
```

Points à connaître avant de lancer :

- **A et B** : ils ne reposent que sur `packages/chat/src` (signature, engine, outbox, store) et suivent le style de `engine.push.test.ts`. Aucune clé réelle n'est utilisée. B remplace le signeur par un faux qui renvoie le payload décodé, ce qui permet de lire dans la signature l'auteur, le parent et la date effectivement signés.
- **C** : j'ai ajouté
  - le tableau d'altérations (contenu, parent modifié ou retiré, date à une milliseconde près, id, canal) et un témoin intact ;
  - un parent absent traité comme un parent `null` ;
  - les clés ou signatures mal formées, sans exception ;
  - le bloc `SIGNATURE_REQUIRED = true`, y compris le rejeu d'un message non signé déjà enregistré, qui reste accepté.
- **Interrupteur** : `MESSAGE` est figé par `as const` côté types seulement. Un cast permet de basculer `SIGNATURE_REQUIRED`, et `afterEach` le remet à `false`.
- **Fichier modifié** : c'est le seul fichier existant touché. Ajoutez les deux nouveaux et remplacez celui-là.

Dis-moi quand les trois passent (ou ce qui casse), et je te donne le plan détaillé du lot 2 pour validation avant tout code.