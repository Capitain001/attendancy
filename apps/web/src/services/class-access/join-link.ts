// Client-safe. Destination du QR et du lien copié.
export function buildClassJoinPath(code: string) {
  return `/join/${encodeURIComponent(code)}`
}

export function buildClassJoinUrl(siteUrl: string, code: string) {
  return new URL(buildClassJoinPath(code), siteUrl).toString()
}
