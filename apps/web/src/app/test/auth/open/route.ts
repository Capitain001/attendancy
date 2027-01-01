// src/app/test/auth/open/route.ts
// Équivalent du clic sur un lien reçu par email : ouvre la session à partir du token_hash.
// Ne passe pas par /auth/callback (qui attend un code PKCE) ; sa destination est reproduite ici.
import { NextRequest, NextResponse } from 'next/server'
import { authTestAllowed } from '@/lib/test-pages'
import { createClient } from '@/utils/supabase/server'
import { getUserInfo } from '@/modules/user'
import { redirectUser } from '@/config/redirects'
import { UPDATE_PASSWORD_PATH } from '@/config/url'

export async function GET(request: NextRequest) {
  if (!authTestAllowed()) return new NextResponse(null, { status: 404 })

  const { searchParams } = request.nextUrl
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type')
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url))

  if (!token_hash || (type !== 'signup' && type !== 'recovery')) {
    return to('/test/auth?erreur=Lien+incomplet')
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ token_hash, type })
  if (error) return to(`/test/auth?erreur=${encodeURIComponent(error.message)}`)

  if (type === 'recovery') return to(UPDATE_PASSWORD_PATH)

  const user = await getUserInfo({ cache: false })
  return to(user ? redirectUser(user) : '/login')
}
