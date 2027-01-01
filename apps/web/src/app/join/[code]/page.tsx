import type { Metadata } from 'next'
import { Suspense } from 'react'

import { JoinClassCard } from '@/components/join/JoinClassCard'
import { JoinClassSignInPrompt } from '@/components/join/JoinClassSignInPrompt'
import { getUserInfo } from '@/modules/user'

export const metadata: Metadata = {
  title: 'Rejoindre une classe | Attendancy',
  robots: { index: false, follow: false },
}

export default function JoinClassPage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6 text-center">
      <Suspense fallback={<p>Chargement…</p>}>
        <JoinClassGate params={params} />
      </Suspense>
    </main>
  )
}

async function JoinClassGate({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, user] = await Promise.all([params, getUserInfo()])
  if (!user?.id) return <JoinClassSignInPrompt code={code} />
  return <JoinClassCard code={code} />
}
