// src/app/test/notif/page.tsx
import { Suspense } from 'react'
import { getFcmTestStatusAction } from './actions'
import { FcmTestClient } from './FcmTestClient'

async function FcmTestLoader() {
  const status = await getFcmTestStatusAction()
  return <FcmTestClient initialStatus={status} />
}

export default function TestNotifPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-lg p-6 text-sm text-muted-foreground">Chargement…</main>}>
      <FcmTestLoader />
    </Suspense>
  )
}
