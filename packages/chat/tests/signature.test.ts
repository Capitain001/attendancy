//packages\chat\tests\signature.test.ts
import { describe, expect, it } from 'vitest'
import { signEnvelope, signingPayload, type SignedFields } from '../src/signature'
import type { Envelope } from '../src/types'

const BASE: SignedFields = {
  v: 1,
  id: '33333333-3333-4333-8333-333333333333',
  channelId: '11111111-1111-4111-8111-111111111111',
  authorId: '00000000-0000-4000-8000-000000000001',
  content: 'bonjour',
  parentId: null,
  createdAt: '2026-12-05T10:00:00.123Z',
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe('signingPayload : format canonique', () => {
  it('encode un tableau JSON à ordre fixe, étiquette de domaine en tête', () => {
    const text = decode(signingPayload(BASE))
    // Le texte exact est le contrat avec le serveur : tout changement doit casser ce test
    expect(text).toBe(
      JSON.stringify([
        'attendancy-msg-v1',
        1,
        BASE.id,
        BASE.channelId,
        BASE.authorId,
        'bonjour',
        null,
        BASE.createdAt,
      ]),
    )
  })

  it('traite parentId absent et parentId nul de la même façon', () => {
    const withNull = signingPayload({ ...BASE, parentId: null })
    const withUndefined = signingPayload({ ...BASE, parentId: undefined })
    expect(withUndefined).toEqual(withNull)
  })

  it('inclut parentId quand il est renseigné', () => {
    const parentId = '44444444-4444-4444-8444-444444444444'
    const parsed = JSON.parse(decode(signingPayload({ ...BASE, parentId })))
    expect(parsed[6]).toBe(parentId)
  })

  it('conserve intact un contenu Unicode ou à échapper', () => {
    const content = 'Éléphant 🐘 « guillemets » "droits" \\ antislash\nligne\ttabulation \u2028'
    const parsed = JSON.parse(decode(signingPayload({ ...BASE, content })))
    expect(parsed[5]).toBe(content)
  })

  it('ignore authorName et sig : l’affichage modifiable ne change pas les octets signés', () => {
    const plain: Envelope = { ...BASE }
    const decorated: Envelope = { ...BASE, authorName: 'Un autre nom', sig: 'signature-quelconque' }
    expect(signingPayload(decorated)).toEqual(signingPayload(plain))
  })

  it.each([
    ['v', { v: 2 as unknown as 1 }],
    ['id', { id: '33333333-3333-4333-8333-333333333334' }],
    ['channelId', { channelId: '11111111-1111-4111-8111-111111111112' }],
    ['authorId', { authorId: '00000000-0000-4000-8000-000000000002' }],
    ['content', { content: 'bonjour !' }],
    ['parentId', { parentId: '44444444-4444-4444-8444-444444444444' }],
    ['createdAt', { createdAt: '2026-12-05T10:00:00.124Z' }],
  ] as const)('change les octets quand %s change', (_champ, change) => {
    expect(signingPayload({ ...BASE, ...change })).not.toEqual(signingPayload(BASE))
  })
})

describe('signEnvelope', () => {
  it('passe exactement les octets canoniques au signeur et renvoie sa chaîne', async () => {
    const received: Uint8Array[] = []
    const result = await signEnvelope(async (payload) => {
      received.push(payload)
      return 'signature-base64'
    }, BASE)

    expect(result).toBe('signature-base64')
    expect(received).toHaveLength(1)
    expect(received[0]).toEqual(signingPayload(BASE))
  })
})