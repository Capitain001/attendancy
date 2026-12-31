import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient, after } = vi.hoisted(() => ({ createClient: vi.fn(), after: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@supabase/supabase-js', () => ({ createClient }))
vi.mock('next/server', () => ({ after }))

import { signalClassAccess } from '../signal'

const httpSend = vi.fn()
const channel = vi.fn()
const removeChannel = vi.fn()
let tasks: Array<() => Promise<unknown>> = []
const runTasks = () => Promise.all(tasks.map((task) => task()))

beforeEach(() => {
  tasks = []
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://supabase.test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-key')
  after.mockReset().mockImplementation((task: () => Promise<unknown>) => {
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

describe('signal d’accès à la classe', () => {
  it('envoie un ping vide sur le sujet de la classe puis ferme', async () => {
    signalClassAccess('c1')
    await runTasks()
    expect(channel).toHaveBeenCalledWith('class-access:c1')
    expect(httpSend).toHaveBeenCalledWith('wake', {}, { timeout: 3_000 })
    expect(removeChannel).toHaveBeenCalledTimes(1)
  })

  it('ne rejette jamais', async () => {
    httpSend.mockRejectedValueOnce(new Error('envoi'))
    removeChannel.mockRejectedValueOnce(new Error('fermeture'))
    signalClassAccess('c1')
    await expect(runTasks()).resolves.toBeDefined()
  })

  it('n’émet rien sans les clés', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    signalClassAccess('c1')
    await runTasks()
    expect(createClient).not.toHaveBeenCalled()
  })

  it('ne lève pas hors requête', () => {
    after.mockImplementation(() => {
      throw new Error('hors requête')
    })
    expect(() => signalClassAccess('c1')).not.toThrow()
  })
})
