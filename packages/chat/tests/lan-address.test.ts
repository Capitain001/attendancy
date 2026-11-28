//packages\chat\tests\lan-address.test.ts
import { describe, expect, it } from 'vitest'
import { parseLanAddress } from '../src/lan-address'

describe('parseLanAddress', () => {
  it('utilise le port par défaut sans port saisi', () => {
    expect(parseLanAddress('192.168.1.20', 47800)).toEqual({
      host: '192.168.1.20',
      port: 47800,
      url: 'ws://192.168.1.20:47800',
    })
  })

  it('lit le port saisi, les espaces et le préfixe ws://', () => {
    expect(parseLanAddress('  ws://10.0.0.5:5000/ ', 47800)?.url).toBe('ws://10.0.0.5:5000')
  })

  it('accepte les quatre plages locales et refuse leurs voisines', () => {
    const ok = ['10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.0.1', '169.254.1.1']
    const ko = ['172.15.0.1', '172.32.0.1', '192.169.0.1', '8.8.8.8', '127.0.0.1', '100.64.0.1']
    for (const ip of ok) expect(parseLanAddress(ip, 1)).not.toBeNull()
    for (const ip of ko) expect(parseLanAddress(ip, 1)).toBeNull()
  })

  it('refuse les saisies invalides', () => {
    const bad = ['', 'localhost', 'exemple.com', '192.168.1', '192.168.1.256', '192.168.1.20:', '192.168.1.20:abc', '192.168.1.20:0', '192.168.1.20:70000', '192.168.1.20:1:2']
    for (const input of bad) expect(parseLanAddress(input, 47800), input).toBeNull()
  })

  it('normalise les zéros de tête', () => {
    expect(parseLanAddress('192.168.001.020', 47800)?.host).toBe('192.168.1.20')
  })
})
