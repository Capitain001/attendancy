// src/app/login/page.tsx
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import Image from 'next/image'
import { getUserInfo } from '@/modules/user'
import { redirectUser } from '@/config/redirects'
import { LoginForm } from '@/components/auth/login/LoginForm'
import { images } from '@/config/images'

export const metadata: Metadata = {
  title: 'Connexion | Attendancy',
  description: 'Connectez-vous à votre espace Attendancy.',
  robots: { index: false, follow: false },
}

// Seuls ces codes sont affichés : le texte de l'URL n'est jamais recopié dans la page
const ERROR_NOTICES: Record<string, string> = {
  callback_failed:
    'La connexion a échoué. Ouvrez le lien reçu dans le navigateur qui a fait la demande, ou connectez-vous avec votre mot de passe.',
}

type Props = { searchParams: Promise<{ next?: string; error?: string }> }

/** Partie propre à la requête (cookies, paramètres d'URL) : elle est streamée. */
async function LoginFormSection({ searchParams }: Props) {
  const user = await getUserInfo()
  if (user?.id) redirect(redirectUser(user))
  const { next, error } = await searchParams

  return <LoginForm next={next} notice={error ? ERROR_NOTICES[error] : undefined} />
}

export default function LoginPage({ searchParams }: Props) {
  return (
    <main className="flex h-[calc(100dvh-3.625rem)] bg-background">
 

      {/* Colonne gauche  : image (masquée sur mobile) */}
      <div className="relative hidden lg:block lg:w-1/2">
        <Image
          src={images.illustration.loginHero}
          alt="Illustration Attendancy"
          fill
          priority
          className="object-cover opacity-20"
        />
      </div>
           {/* Colonne droite : formulaire */}
      <div className="flex w-full lg:w-1/2 items-center justify-center p-4">
        <Suspense fallback={<div className="h-96 w-full max-w-sm animate-pulse rounded-lg bg-muted" />}>
          <LoginFormSection searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  )
}