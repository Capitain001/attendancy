import { describe, expect, it } from 'vitest'
import type { Envelope } from '@attendancy/chat'
import { pickCatchUp } from '../bridge-map'

const HOST = 'hote-1'

const env = (id: string, over: Partial<Envelope> = {}): Envelope => ({
  v: 1,
  id,
  channelId: 'c1',
  authorId: 'auteur-1',
  content: `message ${id}`,
  createdAt: '2026-12-05T10:00:00.000Z',
  sig: 'c2ln',
  ...over,
})

const ids = (envs: Envelope[]) => envs.map((e) => e.id)

describe('pont : rattrapage de la montée', () => {
  it("écarte les messages de l'hôte, les ids déjà lus sur le serveur et les non signés", () => {
    const all = [
      env('a'),
      env('b', { authorId: HOST }),
      env('c'),
      env('d', { sig: null }),
      env('e', { sig: undefined }),
      env('f'),
    ]
    const picked = pickCatchUp(all, { hostUserId: HOST, known: new Set(['c']), perChannel: 10 })
    expect(ids(picked)).toEqual(['a', 'f'])
  })

  it("garde les derniers messages de chaque canal, dans l'ordre de l'instantané", () => {
    const all = [
      env('a1'),
      env('b1', { channelId: 'c2' }),
      env('a2'),
      env('a3'),
      env('b2', { channelId: 'c2' }),
    ]
    const picked = pickCatchUp(all, { hostUserId: HOST, known: new Set(), perChannel: 2 })
    expect(ids(picked)).toEqual(['b1', 'a2', 'a3', 'b2'])
  })

  it("sans identité d'hôte, aucun message n'est écarté pour cette raison", () => {
    const picked = pickCatchUp([env('a', { authorId: HOST })], { hostUserId: null, known: new Set(), perChannel: 10 })
    expect(ids(picked)).toEqual(['a'])
  })

  it("un instantané vide ne rattrape rien", () => {
    expect(pickCatchUp([], { hostUserId: HOST, known: new Set(), perChannel: 10 })).toEqual([])
  })
})
