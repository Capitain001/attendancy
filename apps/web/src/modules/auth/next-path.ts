// Client-safe. Destination demandée après connexion ou inscription.
const INTERNAL_ORIGIN = 'http://internal'

export function resolveSafeNextPath(next: string | null | undefined) {
  // « \ » est lu comme « / » par les navigateurs.
  if (!next?.startsWith('/') || next.includes('\\')) return null
  try {
    const url = new URL(next, INTERNAL_ORIGIN)
    if (url.origin !== INTERNAL_ORIGIN || url.pathname.startsWith('//')) return null
    return url.pathname + url.search
  } catch {
    return null
  }
}

export function buildPathWithNext(path: string, next: string | null | undefined) {
  const safeNext = resolveSafeNextPath(next)
  return safeNext ? `${path}?next=${encodeURIComponent(safeNext)}` : path
}
