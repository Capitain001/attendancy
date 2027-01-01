// src/app/auth/signup/personal/page.tsx
import { Suspense } from 'react'

import { SignupPersonalForm } from '@/components/auth/signup/SignupPersonalForm'
import { signupPersonalAction } from '@/modules/auth/actions/signup'

type Props = { searchParams: Promise<{ next?: string }> }

export default function SignupPage({ searchParams }: Props) {
  return (
    <Suspense>
      <SignupPersonal searchParams={searchParams} />
    </Suspense>
  )
}

async function SignupPersonal({ searchParams }: Props) {
  const { next } = await searchParams
  return <SignupPersonalForm action={signupPersonalAction} next={next} />
}
