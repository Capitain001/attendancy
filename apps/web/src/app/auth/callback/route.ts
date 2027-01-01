// src/app/auth/callback/route.ts

import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getUserInfo } from '@/modules/user'
import { redirectUser } from '@/config/redirects'
import { createUserRecord } from '@/modules/auth/database'
import { resolveSafeNextPath } from '@/modules/auth/next-path'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  const inviteToken = searchParams.get('inviteToken')

  if (!code) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(new URL('/login?error=callback_failed', request.url))
  }

  // Invitation acceptée → compléter le profil
  if (inviteToken) {
    return NextResponse.redirect(new URL(`/auth/invite?token=${inviteToken}`, request.url))
  }

  const user = await getUserInfo({ cache: false })

  if (!user) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Destination demandée (ex. /join/<code>) : prioritaire sur la création d'établissement.
  const nextPath = resolveSafeNextPath(searchParams.get('next'))
  if (nextPath && user.id && user.email) {
    // Un compte Google neuf n'a pas encore sa ligne User.
    await createUserRecord({ id: user.id, email: user.email })
    return NextResponse.redirect(new URL(nextPath, request.url))
  }

  // DIRECTION sans org → setup de l'organisation
  const needsOrgSetup = user.function === 'PRINCIPAL' && !user.organization?.id
  if (needsOrgSetup) {
    return NextResponse.redirect(new URL('/auth/org/setup', request.url))
  }

  return NextResponse.redirect(new URL(redirectUser(user), request.url))
}

