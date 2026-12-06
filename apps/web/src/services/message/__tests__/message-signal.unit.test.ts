import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient, after } = vi.hoisted(() => ({
  createClient: vi.fn(),
  after: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@supabase/supabase-js', () => ({ createClient }))
vi.mock('next/server', () => ({ after }))

import { signalBridge } from '../signal'
import { BRIDGE_SIGNAL_TIMEOUT } from '../constants'

const H = '22222222-2222-4222-8222-222222222222'
const CH = '44444444-4444-4444-8444-444444444444'
const CH2 = '55555555-5555-4555-8555-555555555555'
const ORG = '66666666-6666-4666-8666-666666666666'

let tasks: Array<() => Promise<unknown>> = []
const runTasks = () => Promise.all(tasks.map((task) => task()))

const httpSend = vi.fn()
const channel = vi.fn()
const removeChannel = vi.fn()

beforeEach(() => {
  tasks = []
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://supabase.test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key')
  after.mockReset()
  after.mockImplementation((task: () => Promise<unknown>) => {
    tasks.push(task)
  })
  httpSend.mockReset().mockResolvedValue({ success: true })
  channel.mockReset().mockReturnValue({ httpSend })
  removeChannel.mockReset().mockResolvedValue('ok')
  createClient.mockReset().mockReturnValue({ channel, removeChannel })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('signal du pont (serveur)', () => {
  it('une émission par canal distinct, sur le sujet de l’organisation, puis fermeture', async () => {
    signalBridge({ orgId: ORG, by: H, channelIds: [CH, CH, CH2] })
    expect(httpSend).not.toHaveBeenCalled()
    await runTasks()
    expect(createClient).toHaveBeenCalledWith('http://supabase.test', 'service-key', {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    expect(channel).toHaveBeenCalledWith(`bridge:${ORG}`)
    expect(httpSend).toHaveBeenCalledTimes(2)
    expect(httpSend).toHaveBeenCalledWith('wake', { channelId: CH, by: H }, { timeout: BRIDGE_SIGNAL_TIMEOUT })
    expect(httpSend).toHaveBeenCalledWith('wake', { channelId: CH2, by: H }, { timeout: BRIDGE_SIGNAL_TIMEOUT })
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('aucun canal : rien n’est planifié', () => {
    signalBridge({ orgId: ORG, by: H, channelIds: [] })
    expect(after).not.toHaveBeenCalled()
  })

  it('l’échec d’un canal n’empêche ni les autres ni la fermeture, et ne rejette jamais', async () => {
    httpSend.mockRejectedValueOnce(new Error('fetch failed'))
    signalBridge({ orgId: ORG, by: H, channelIds: [CH, CH2] })
    await expect(runTasks()).resolves.toBeDefined()
    expect(httpSend).toHaveBeenCalledTimes(2)
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('une fermeture qui échoue est ignorée', async () => {
    removeChannel.mockRejectedValueOnce(new Error('boom'))
    signalBridge({ orgId: ORG, by: H, channelIds: [CH] })
    await expect(runTasks()).resolves.toBeDefined()
  })

  it('hors requête (after indisponible) : ignoré, sans exception', () => {
    after.mockImplementation(() => {
      throw new Error('after was called outside a request scope')
    })
    expect(() => signalBridge({ orgId: ORG, by: H, channelIds: [CH] })).not.toThrow()
    expect(httpSend).not.toHaveBeenCalled()
  })

  it('clés d’environnement absentes : rien n’est émis', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    signalBridge({ orgId: ORG, by: H, channelIds: [CH] })
    await runTasks()
    expect(createClient).not.toHaveBeenCalled()
    expect(httpSend).not.toHaveBeenCalled()
  })
})
