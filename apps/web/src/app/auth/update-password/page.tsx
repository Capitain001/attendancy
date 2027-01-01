// src/app/auth/update-password/page.tsx
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getUserInfo } from '@/modules/user'
import { UpdatePasswordForm } from '@/components/auth/password/UpdatePasswordForm'

export const metadata: Metadata = {
  title: 'Nouveau mot de passe | Attendancy',
  robots: { index: false, follow: false },
}

export default function UpdatePasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <Suspense>
        <UpdatePassword />
      </Suspense>
    </div>
  )
}

// Accessible avec une session : celle du lien de réinitialisation ou une connexion normale
async function UpdatePassword() {
  const user = await getUserInfo()
  if (!user?.id) redirect('/auth/forgot-password')
  return <UpdatePasswordForm />
}
