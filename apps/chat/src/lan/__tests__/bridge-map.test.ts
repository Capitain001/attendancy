//apps/chat/src/lan/__tests__/bridge-map.test.ts
import { describe, expect, it } from 'vitest'
import {
  toCursor,
  toEnvelope,
  toOutcomes,
  toRelayedInput,
  toVerdicts,
  type BridgeMessageRow,
  type RelayedResult,
} from '../bridge-map'

const row = (over: Partial<BridgeMessageRow> = {}): BridgeMessageRow => ({
  id: 'm1',
  channelId: 'c1',
  userId: 'u1',
  content: 'Bonjour',
  createdAt: '2026-12-05T10:00:00.000Z',
  parentId: null,
  signature: 'c2ln',
  user: { firstName: 'Ada', lastName: 'Lovelace' },
  ...over,
})

describe('pont : traduction de la réponse du serveur', () => {
  it('rend un message en enveloppe : auteur, nom, date ISO, signature', () => {
    expect(toEnvelope(row({ parentId: 'p1' }))).toEqual({
      v: 1,
      id: 'm1',
      channelId: 'c1',
      authorId: 'u1',
      authorName: 'Ada Lovelace',
      content: 'Bonjour',
      parentId: 'p1',
      createdAt: '2026-12-05T10:00:00.000Z',
      sig: 'c2ln',
    })
  })

  it('un message sans signature garde sig null, sans nom il garde authorName null', () => {
    const e = toEnvelope(row({ signature: null, user: { firstName: null, lastName: null } }))
    expect(e).toMatchObject({ sig: null, authorName: null })
  })

  it('ignore un message sans auteur', () => {
    expect(toEnvelope(row({ userId: null, user: null }))).toBeNull()
  })

  it('accepte des dates déjà converties en Date', () => {
    const e = toEnvelope(row({ createdAt: new Date('2026-12-05T10:00:00.000Z') }))
    expect(e?.createdAt).toBe('2026-12-05T10:00:00.000Z')
  })

  it("le curseur garde l'id seulement quand il y en a un", () => {
    const d = new Date('2026-12-05T10:00:00.000Z')
    expect(toCursor({ updatedAt: d })).toEqual({ updatedAt: '2026-12-05T10:00:00.000Z' })
    expect(toCursor({ updatedAt: d, id: 'x' })).toEqual({ updatedAt: '2026-12-05T10:00:00.000Z', id: 'x' })
  })

  it("traduit le refus d'appartenance et garde les autres erreurs", () => {
    const outcomes = toOutcomes(
      [
        { channelId: 'c1', error: 'Accès refusé au canal', code: 'FORBIDDEN' },
        { channelId: 'c2', error: 'Erreur serveur', code: 'SERVER_ERROR' },
      ],
      'FORBIDDEN',
    )
    expect(outcomes).toEqual([
      { channelId: 'c1', error: 'not_member' },
      { channelId: 'c2', error: 'Erreur serveur' },
    ])
  })

  it('une page garde ses messages (sans ceux sans auteur), more et le curseur', () => {
    const [outcome] = toOutcomes(
      [
        {
          channelId: 'c1',
          items: [row({ id: 'a' }), row({ id: 'b', userId: null, user: null }), row({ id: 'c' })],
          more: true,
          next: { updatedAt: new Date('2026-12-05T10:00:00.000Z'), id: 'c' },
        },
      ],
      'FORBIDDEN',
    )
    expect(outcome).toMatchObject({
      channelId: 'c1',
      page: { more: true, next: { updatedAt: '2026-12-05T10:00:00.000Z', id: 'c' } },
    })
    expect('page' in outcome! && outcome.page.items.map((e) => e.id)).toEqual(['a', 'c'])
  })
})

describe('pont : traduction de la montée', () => {
  it("une enveloppe devient un message relayé : sig -> signature, sans authorName, parentId null par défaut", () => {
    expect(
      toRelayedInput({
        v: 1,
        id: 'm1',
        channelId: 'c1',
        authorId: 'u1',
        authorName: 'Ada Lovelace',
        content: 'Bonjour',
        createdAt: '2026-12-05T10:00:00.000Z',
        sig: 'c2ln',
      }),
    ).toEqual({
      id: 'm1',
      channelId: 'c1',
      authorId: 'u1',
      content: 'Bonjour',
      parentId: null,
      createdAt: '2026-12-05T10:00:00.000Z',
      signature: 'c2ln',
    })
  })

  it('garde le parentId quand il y en a un', () => {
    const input = toRelayedInput({
      v: 1,
      id: 'm2',
      channelId: 'c1',
      authorId: 'u1',
      content: 'Réponse',
      parentId: 'm1',
      createdAt: '2026-12-05T10:00:00.000Z',
      sig: 'c2ln',
    })
    expect(input.parentId).toBe('m1')
  })

  it("un verdict par résultat : succès = done, code transitoire = retry, tout autre refus = drop", () => {
    const results: RelayedResult[] = [
      { id: 'a', data: { id: 'a', created: true } },
      { id: 'b', error: 'Message parent introuvable', code: 'NOT_FOUND' },
      { id: 'c', error: 'Signature invalide', code: 'BAD_REQUEST' },
      { id: null, error: 'Date invalide', code: 'VALIDATION' },
    ]
    expect(toVerdicts(results, ['NOT_FOUND'])).toEqual([
      { verdict: 'done' },
      { verdict: 'retry', reason: 'NOT_FOUND' },
      { verdict: 'drop', reason: 'BAD_REQUEST' },
      { verdict: 'drop', reason: 'VALIDATION' },
    ])
  })
})
