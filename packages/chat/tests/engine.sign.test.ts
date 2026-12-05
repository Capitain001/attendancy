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
