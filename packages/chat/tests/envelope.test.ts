//packages\chat\tests\envelope.test.ts
import { describe, expect, it } from 'vitest'
import { sanitizeEnvelope } from '../src/envelope'
import { MAX_CONTENT_LENGTH } from '../src/limits'

const ID = '11111111-1111-4111-8111-111111111111'
const CHANNEL = '22222222-2222-4222-8222-222222222222'

const valid = () => ({
  v: 1,
  id: ID,
  channelId: CHANNEL,
  authorId: 'a',
  content: 'salut',
  createdAt: '2026-11-28T10:00:00.000Z',
})

describe('sanitizeEnvelope', () => {
  it('reconstruit l\'enveloppe sans les champs inconnus', () => {
    const clean = sanitizeEnvelope({ ...valid(), intrus: 'x', authorName: 'Ada', sig: 's' })
    expect(clean).toEqual({
      v: 1,
      id: ID,
      channelId: CHANNEL,
      authorId: 'a',
      authorName: 'Ada',
      content: 'salut',
      parentId: null,
      createdAt: '2026-11-28T10:00:00.000Z',
      sig: 's',
    })
    expect(clean).not.toHaveProperty('intrus')
  })

  it('tronque le nom affiché à 100 caractères', () => {
    expect(sanitizeEnvelope({ ...valid(), authorName: 'n'.repeat(150) })?.authorName).toHaveLength(100)
  })

  it('refuse ce qui n\'est pas une enveloppe valide', () => {
    const bad: unknown[] = [
      null,
      'texte',
      { ...valid(), v: 2 },
      { ...valid(), id: 'pas-un-uuid' },
      { ...valid(), channelId: 'pas-un-uuid' },
      { ...valid(), authorId: '' },
      { ...valid(), authorId: 'a'.repeat(65) },
      { ...valid(), content: '   ' },
      { ...valid(), content: 'x'.repeat(MAX_CONTENT_LENGTH + 1) },
      { ...valid(), parentId: 'pas-un-uuid' },
      { ...valid(), createdAt: 'hier' },
    ]
    for (const raw of bad) expect(sanitizeEnvelope(raw)).toBeNull()
  })

  it('accepte un parent valide', () => {
    expect(sanitizeEnvelope({ ...valid(), parentId: CHANNEL })?.parentId).toBe(CHANNEL)
  })
})
