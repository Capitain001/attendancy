//apps\chat\src\routes\lan.tsx
import { createFileRoute } from '@tanstack/react-router'
import { LanPage } from '../lan/LanPage'

// Hors du layout `_app` : aucune garde d'auth, aucun fournisseur du chat en ligne
export const Route = createFileRoute('/lan')({
  component: LanPage,
})
