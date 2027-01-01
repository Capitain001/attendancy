// src/app/test/auth/auth-test-rules.ts
// Règles pures du banc de test auth : adresses et conditions, sans effet de bord.

export const AUTH_TEST_EMAIL_DOMAIN = '@attendancy.test'
const AUTH_TEST_PATH = '/test/auth'

export function isAuthTestEmail(email: string | null | undefined) {
  return !!email?.endsWith(AUTH_TEST_EMAIL_DOMAIN)
}

export function buildAuthTestResultPath(params: Record<string, string>) {
  return `${AUTH_TEST_PATH}?${new URLSearchParams(params)}`
}

export function buildAuthScreenPath(screenKey: string) {
  return `${AUTH_TEST_PATH}/ui?ecran=${screenKey}`
}

export function buildSimulatedEmailLinkPath(type: 'signup' | 'recovery', tokenHash: string) {
  return `${AUTH_TEST_PATH}/open?${new URLSearchParams({ type, token_hash: tokenHash })}`
}

// Seuls les liens internes ou Supabase sont rendus cliquables
export function resolveInboxLinkHref(link: string | undefined, supabaseUrl: string | undefined) {
  if (!link) return null
  if (link.startsWith(`${AUTH_TEST_PATH}/open?`)) return link
  return supabaseUrl && link.startsWith(`${supabaseUrl}/`) ? link : null
}

export function canSendTestInvitation(
  user: { role?: string | null; organization?: { slug?: string | null } | null } | null | undefined,
) {
  return !!user?.organization?.slug && (user.role === 'DIRECTION' || user.role === 'TEACHER')
}
