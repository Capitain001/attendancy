//packages\chat\src\lan-address.ts
// Saisie manuelle de l'adresse d'un salon : « 192.168.1.20 » ou « 192.168.1.20:47800 ».
// Seules les adresses locales sont acceptées (même ensemble que le lien d'appairage : 10/8,
// 172.16/12, 192.168/16, 169.254/16) : jamais de connexion vers un hôte quelconque.

export type LanAddress = { host: string; port: number; url: string }

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const PORT = /^\d{1,5}$/

function isLocal(octets: number[]): boolean {
  const [a, b] = octets
  if (a === undefined || b === undefined) return false
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
}

export function parseLanAddress(input: string, defaultPort: number): LanAddress | null {
  const text = input.trim().replace(/^ws:\/\//i, '').replace(/\/+$/, '')
  const [rawHost, rawPort, ...rest] = text.split(':')
  if (rest.length > 0 || !rawHost) return null

  const match = IPV4.exec(rawHost)
  if (!match) return null
  const octets = match.slice(1).map(Number)
  if (octets.some((o) => o > 255) || !isLocal(octets)) return null

  let port = defaultPort
  if (rawPort !== undefined) {
    if (!PORT.test(rawPort)) return null
    port = Number(rawPort)
  }
  if (port < 1 || port > 65535) return null

  const host = octets.join('.')
  return { host, port, url: `ws://${host}:${port}` }
}
