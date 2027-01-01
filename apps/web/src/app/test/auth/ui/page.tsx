// src/app/test/auth/ui/page.tsx
// Un écran par URL (?ecran=login) : pas d'identifiants en double, adresses stables pour les tests.
import Link from 'next/link'
import { Suspense } from 'react'
import { SCREENS } from './screens'

type Props = { searchParams: Promise<{ ecran?: string }> }

export default function AuthScreensPage({ searchParams }: Props) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-6">
      <Link href="/test/auth" className="text-sm underline">Retour au banc de test</Link>
      <Suspense>
        <Screen searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Screen({ searchParams }: Props) {
  const { ecran = 'login' } = await searchParams
  const screen = Object.hasOwn(SCREENS, ecran) ? SCREENS[ecran] : SCREENS.login

  return (
    <section className="space-y-3">
      <h1 className="text-lg font-medium">{screen.title}</h1>
      <p className="text-xs text-muted-foreground">
        {screen.locked
          ? 'aucun email n est envoyé'
          : 'Les formulaires appellent les vraies actions avec la session courante.'}
      </p>
      <div className="rounded-lg border p-4" inert={screen.locked} data-testid="screen">
        {screen.render()}
      </div>
    </section>
  )
}
