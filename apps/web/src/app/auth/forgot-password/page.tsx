// src/app/auth/forgot-password/page.tsx
import type { Metadata } from 'next'
import { Suspense } from 'react'
import ForgotPassword from '@/components/auth/password/ForgotPassword'

export const metadata: Metadata = {
  title: 'Mot de passe oublié | Attendancy',
  robots: { index: false, follow: false },
}

type Props = { searchParams: Promise<{ error?: string }> }

// Page publique : on la visite justement quand on ne peut pas se connecter
export default function ForgotPasswordPage({ searchParams }: Props) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Suspense>
        <ForgotPasswordContent searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function ForgotPasswordContent({ searchParams }: Props) {
  const { error } = await searchParams
  return (
    <ForgotPassword
      notice={error === 'expired' ? 'Ce lien a expiré. Demandez-en un nouveau.' : undefined}
    />
  )
}
