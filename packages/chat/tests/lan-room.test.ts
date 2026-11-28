//packages\chat\tests\lan-room.test.ts
import { describe, expect, it } from 'vitest'
import type { ChatTransport, TransportStatus } from '../src/engine'
import { createLanRoom } from '../src/lan-room'
import type { TransportTrace } from '../src/trace'
import type { Envelope } from '../src/types'

const ROOM = '33333333-3333-4333-8333-333333333333'
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const peerEnv = (n: number, extra: Partial<Envelope> = {}): Envelope => ({
  v: 1,
  id: uuid(n),
  channelId: ROOM,
  authorId: 'autre',
  authorName: 'Ada',
  content: `message ${n}`,
  parentId: null,
  createdAt: '2026-11-28T10:00:00.000Z',
  ...extra,
})

function fakeTransport() {
  const recv = new Set<(e: Envelope) => void>()
  const statusCbs = new Set<(s: TransportStatus) => void>()
  const traceCbs = new Set<(t: TransportTrace) => void>()
  const h = {
    status: 'idle' as TransportStatus,
    failure: null as string | null,
    omitted: 0,
    started: 0,
    stopped: 0,
    sent: [] as Envelope[],
    sendImpl: async (_env: Envelope): Promise<void> => {},
    setStatus(s: TransportStatus) {
      h.status = s
      statusCbs.forEach((cb) => cb(s))
    },
    receive: (e: Envelope) => recv.forEach((cb) => cb(e)),
    trace: (t: TransportTrace) => traceCbs.forEach((cb) => cb(t)),
  }
  const transport: ChatTransport = {
    name: 'fake',
    start: () => void h.started++,
    stop: () => {
      h.stopped++
      h.setStatus('closed')
    },
    status: () => h.status,
    failure: () => h.failure,
    omitted: () => h.omitted,
    send: (env) => {
      h.sent.push(env)
      return h.sendImpl(env)
    },
    onReceive: (cb) => (recv.add(cb), () => void recv.delete(cb)),
    onStatus: (cb) => (statusCbs.add(cb), () => void statusCbs.delete(cb)),
    onTrace: (cb) => (traceCbs.add(cb), () => void traceCbs.delete(cb)),
  }
  return { h, transport }
}

function setup(extra: { maxMessages?: number; maxJournal?: number } = {}) {
  const { h, transport } = fakeTransport()
  let clock = 1_800_000_000_000
  let counter = 100
  const room = createLanRoom({
    userId: 'moi',
    userName: 'Moi',
    roomId: ROOM,
    transport,
    now: () => new Date(clock),
    newId: () => uuid(counter++),
    ...extra,
  })
  room.start()
  return { h, room, advance: (ms: number) => void (clock += ms) }
}

describe('salon LAN', () => {
  it('affiche les messages des pairs', () => {
    const { h, room } = setup()
    h.receive(peerEnv(1))
    const [m] = room.getState().messages
    expect(m).toMatchObject({ id: uuid(1), content: 'message 1', own: false, status: 'received', authorName: 'Ada' })
    expect(room.getState().stats.received).toBe(1)
  })

  it('ignore invalides, hors salon, de soi-même et doublons', () => {
    const { h, room } = setup()
    h.receive(peerEnv(1, { content: '   ' }))
    h.receive(peerEnv(2, { channelId: uuid(999) }))
    h.receive(peerEnv(3, { authorId: 'moi' }))
    h.receive(peerEnv(4))
    h.receive(peerEnv(4))
    expect(room.getState().messages.map((m) => m.id)).toEqual([uuid(4)])
  })

  it('envoi réussi : en cours puis confirmé, avec la latence mesurée', async () => {
    const { h, room, advance } = setup()
    h.sendImpl = async () => advance(42)
    const sending = room.send('  bonjour ')
    expect(room.getState().messages[0]).toMatchObject({ content: 'bonjour', own: true, status: 'sending' })
    await sending
    const state = room.getState()
    expect(state.messages[0]?.status).toBe('sent')
    expect(state.stats).toMatchObject({ sent: 1, failed: 0, ackLatency: { last: 42, average: 42 } })
    expect(h.sent[0]).toMatchObject({ v: 1, channelId: ROOM, authorId: 'moi', authorName: 'Moi', content: 'bonjour' })
  })

  it('envoi refusé : la raison est gardée, le renvoi réutilise la même enveloppe', async () => {
    const { h, room } = setup()
    h.sendImpl = async () => {
      throw new Error('not_connected')
    }
    await room.send('x')
    expect(room.getState().messages[0]).toMatchObject({ status: 'failed', reason: 'not_connected' })
    expect(room.getState().stats.failed).toBe(1)

    h.sendImpl = async () => {}
    await room.retry(room.getState().messages[0]!.id)
    expect(room.getState().messages[0]).toMatchObject({ status: 'sent', reason: null })
    expect(h.sent).toHaveLength(2)
    expect(h.sent[1]).toEqual(h.sent[0])
  })

  it('un message vide n\'est pas envoyé, et un message non refusé ne se renvoie pas', async () => {
    const { h, room } = setup()
    await room.send('   ')
    expect(h.sent).toHaveLength(0)
    await room.send('ok')
    await room.retry(room.getState().messages[0]!.id)
    expect(h.sent).toHaveLength(1)
  })

  it('suit le statut, l\'échec et l\'historique omis du transport', () => {
    const { h, room } = setup()
    h.omitted = 3
    h.setStatus('connected')
    expect(room.getState()).toMatchObject({ status: 'connected', omitted: 3, failure: null })
    h.failure = 'bad_token'
    h.setStatus('closed')
    expect(room.getState()).toMatchObject({ status: 'closed', failure: 'bad_token' })
  })

  it('journalise statut, traces du transport et confirmations, dans la limite fixée', async () => {
    const { h, room } = setup({ maxJournal: 3 })
    h.setStatus('connecting')
    h.trace({ kind: 'welcome', backlog: 2, omitted: 0, peers: 1 })
    h.setStatus('connected')
    await room.send('x')
    const kinds = room.getState().journal.map((j) => j.event.kind)
    expect(kinds).toEqual(['welcome', 'status', 'ack'])
  })

  it('annonce les ids reçus ET envoyés', async () => {
    const { h, room } = setup()
    h.receive(peerEnv(1))
    await room.send('x')
    expect(room.knownIds()).toEqual([uuid(1), uuid(100)])
  })

  it('borne le nombre de messages gardés', () => {
    const { h, room } = setup({ maxMessages: 2 })
    ;[1, 2, 3].forEach((n) => h.receive(peerEnv(n)))
    expect(room.getState().messages.map((m) => m.id)).toEqual([uuid(2), uuid(3)])
    expect(room.knownIds()).not.toContain(uuid(1))
  })

  it('stop arrête le transport, enregistre « closed » puis se désabonne', () => {
    const { h, room } = setup()
    h.setStatus('connected')
    room.stop()
    expect(h.stopped).toBe(1)
    expect(room.getState().status).toBe('closed')
    h.receive(peerEnv(1))
    expect(room.getState().messages).toHaveLength(0)
  })

  it('l\'état ne change de référence que lorsqu\'il change', () => {
    const { h, room } = setup()
    const before = room.getState()
    expect(room.getState()).toBe(before)
    h.receive(peerEnv(1))
    expect(room.getState()).not.toBe(before)
  })
})
