// src/app/test/layout.tsx
// Toutes les pages de test répondent 404 en production.
// Un layout ne protège pas les actions serveur : chacune doit vérifier la règle elle-même.
import { notFound } from 'next/navigation'
import { testPagesAllowed } from '@/lib/test-pages'

export default function TestLayout({ children }: { children: React.ReactNode }) {
  if (!testPagesAllowed()) notFound()
  return children
}
