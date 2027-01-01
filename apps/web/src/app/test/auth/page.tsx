// src/app/test/auth/page.tsx
// Banc de test du flux auth. Les attributs data-testid servent aux navigateurs automatisés.
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { redirectUser } from '@/config/redirects'
import { getUserInfo } from '@/modules/user'
import {
  signOutTest,
  startDirection,
  startInvite,
  startPersonal,
  startRecovery,
} from './actions'
import {
  buildAuthScreenPath,
  canSendTestInvitation,
  isAuthTestEmail,
  resolveInboxLinkHref,
} from './auth-test-rules'
import { SCREENS } from './ui/screens'

export const metadata: Metadata = {
  title: 'Test auth | Attendancy',
  robots: { index: false, follow: false },
}

type Props = { searchParams: Promise<{ lien?: string; email?: string; erreur?: string }> }

export default function AuthTestPage({ searchParams }: Props) {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Test du flux auth</h1>
        <p className="text-sm text-muted-foreground">
          Aucun email envoyé. Comptes créés dans la base de développement, mot de passe Test-1234!
        </p>
      </header>

      <Suspense>
        <Inbox searchParams={searchParams} />
        <Session />
      </Suspense>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Écrans seuls</h2>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(SCREENS).map(([key, screen]) => (
            <li key={key}>
              <Button asChild variant="outline" size="sm">
                <Link href={buildAuthScreenPath(key)}>{screen.title}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// Boîte de réception simulée : le lien qu'un email aurait contenu
async function Inbox({ searchParams }: Props) {
  const { lien, email, erreur } = await searchParams
  const href = resolveInboxLinkHref(lien, process.env.NEXT_PUBLIC_SUPABASE_URL)

  if (!href && !erreur) return null
  return (
    <section className="space-y-2 rounded-lg border p-4" data-testid="inbox">
      <h2 className="text-lg font-medium">Boîte de réception simulée</h2>
      {erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
      {href && (
        <>
          <p className="text-sm">Pour : <span data-testid="inbox-email">{email}</span></p>
          {/* <a> et non <Link> : le préchargement consommerait le jeton */}
          <Button asChild>
            <a href={href} data-testid="inbox-link">Ouvrir le lien reçu</a>
          </Button>
        </>
      )}
    </section>
  )
}

// État courant puis points de départ des parcours
async function Session() {
  const user = await getUserInfo({ cache: false })
  const canInvite = canSendTestInvitation(user)

  return (
    <>
      <section className="space-y-3 rounded-lg border p-4" data-testid="session">
        <h2 className="text-lg font-medium">Session</h2>
        {user ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Email</dt>
              <dd data-testid="session-email">{user.email}</dd>
              <dt className="text-muted-foreground">Rôle</dt>
              <dd data-testid="session-role">{user.role}</dd>
              <dt className="text-muted-foreground">Statut</dt>
              <dd data-testid="session-status">{user.status}</dd>
              <dt className="text-muted-foreground">Organisation</dt>
              <dd data-testid="session-org">{user.organization?.slug || 'aucune'}</dd>
              <dt className="text-muted-foreground">Destination</dt>
              <dd>
                <Link href={redirectUser(user)} className="underline" data-testid="session-next">
                  {redirectUser(user)}
                </Link>
              </dd>
            </dl>
            <form action={signOutTest}>
              <Button type="submit" variant="outline" size="sm">Se déconnecter</Button>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Aucune session.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Parcours</h2>
        <div className="flex flex-wrap gap-2">
          <form action={startDirection}>
            <Button type="submit" data-testid="start-direction">Inscription direction</Button>
          </form>
          <form action={startPersonal}>
            <Button type="submit" data-testid="start-personal">Inscription personnelle</Button>
          </form>
          <form action={startInvite}>
            <Button type="submit" data-testid="start-invite" disabled={!canInvite}>
              Inviter un enseignant
            </Button>
          </form>
          <Button asChild variant="outline">
            <a href="/auth/callback?error=access_denied&error_code=otp_expired" data-testid="start-expired">
              Lien expiré
            </a>
          </Button>
        </div>
        {!canInvite && (
          <p className="text-xs text-muted-foreground">
            L’invitation demande une session avec une organisation (commencez par « direction »).
          </p>
        )}

        <form action={startRecovery} className="flex flex-wrap gap-2">
          <Input
            name="email"
            type="email"
            required
            defaultValue={isAuthTestEmail(user?.email) ? user?.email : ''}
            placeholder="compte@attendancy.test"
            aria-label="Compte de test"
            className="max-w-xs"
          />
          <Button type="submit" variant="outline" data-testid="start-recovery">
            Mot de passe oublié
          </Button>
        </form>
      </section>
    </>
  )
}
