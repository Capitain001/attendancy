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
