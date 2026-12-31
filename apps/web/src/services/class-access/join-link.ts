// Client-safe. Destination du QR et du lien copié.
export function buildClassJoinUrl(siteUrl: string, code: string) {
  return new URL(`/join/${encodeURIComponent(code)}`, siteUrl).toString()
}
