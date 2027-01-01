// src/app/test/auth/actions.ts
// Parcours auth sans email : Supabase génère les liens (generateLink) sans les envoyer,
// la page les affiche dans une « boîte de réception » simulée.
'use server'

import { notFound, redirect } from 'next/navigation'
import { authTestAllowed } from '@/lib/test-pages'
import { createAdminClient } from '@/utils/supabase/server'
import { createUserRecord } from '@/modules/auth/database'
import { logout } from '@/modules/auth/supabase'
import { updateUserAccess } from '@/modules/user/access'
import { inviteUser } from '@/modules/invitation/user'
import type { AppMetadataPatch } from '@/types/user'
import {
  AUTH_TEST_EMAIL_DOMAIN,
  buildAuthTestResultPath,
  buildSimulatedEmailLinkPath,
  isAuthTestEmail,
} from './auth-test-rules'

const PASSWORD = 'Test-1234!'

function assertAuthTestAllowed() {
  if (!authTestAllowed()) notFound()
}

// Retour sur la page avec le résultat (lien reçu ou erreur)
function redirectToAuthTestPage(params: Record<string, string>): never {
  redirect(buildAuthTestResultPath(params))
}

function generateTestEmail(kind: string) {
  return `test-${kind}-${Date.now()}${AUTH_TEST_EMAIL_DOMAIN}`
}

// Équivalent de signUpPrincipal / signUpPersonal, sans envoi d'email
async function signupByLink(kind: string, access: AppMetadataPatch): Promise<never> {
  assertAuthTestAllowed()
  const email = generateTestEmail(kind)
  const supabase = await createAdminClient()
  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'signup',
    email,
    password: PASSWORD,
  })
  if (error || !data.user) redirectToAuthTestPage({ erreur: error?.message ?? 'Lien non généré' })

  await updateUserAccess(data.user.id, access)
  await createUserRecord({ id: data.user.id, email })

  redirectToAuthTestPage({ email, lien: buildSimulatedEmailLinkPath('signup', data.properties.hashed_token) })
}

export async function startDirection() {
  await signupByLink('direction', { role: 'DIRECTION', function: 'PRINCIPAL' })
}

export async function startPersonal() {
  await signupByLink('personal', {})
}

// Mot de passe oublié : réservé aux comptes de test, pour ne jamais prendre un vrai compte
export async function startRecovery(formData: FormData) {
  assertAuthTestAllowed()
  const email = String(formData.get('email') ?? '').trim()
  if (!isAuthTestEmail(email)) redirectToAuthTestPage({ erreur: `Compte de test attendu (${AUTH_TEST_EMAIL_DOMAIN})` })

  const supabase = await createAdminClient()
  const { data, error } = await supabase.auth.admin.generateLink({ type: 'recovery', email })
  if (error) redirectToAuthTestPage({ erreur: error.message })

  redirectToAuthTestPage({ email, lien: buildSimulatedEmailLinkPath('recovery', data.properties.hashed_token) })
}

// Invitation réelle en mode « lien » : demande une session direction ou enseignant avec organisation
export async function startInvite() {
  assertAuthTestAllowed()
  const email = generateTestEmail('invite')
  const result = await inviteUser({ email, role: 'TEACHER', deliveryMethod: 'link' })
  if (!result.data || !('link' in result.data) || !result.data.link) {
    redirectToAuthTestPage({ erreur: result.error ?? 'Lien non généré' })
  }
  redirectToAuthTestPage({ email, lien: String(result.data.link) })
}

export async function signOutTest() {
  assertAuthTestAllowed()
  await logout()
  redirectToAuthTestPage({})
}
