// src/app/test/auth/layout.tsx
import { notFound } from 'next/navigation'
import { authTestAllowed } from '@/lib/test-pages'

export default function AuthTestLayout({ children }: { children: React.ReactNode }) {
  if (!authTestAllowed()) notFound()
  return children
}
