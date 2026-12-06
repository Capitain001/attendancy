import { createFileRoute } from '@tanstack/react-router'
import { LanPage } from '../lan/LanPage'
import { ScreenFrame } from '../components/shell'

// Hors du layout `_app` : aucune garde d'auth, aucun fournisseur du chat en ligne.
// Même cadre visuel que le reste de l'application (barre de retour, contenu défilant).
export const Route = createFileRoute('/lan')({
  component: LanRoute,
})

function LanRoute() {
  return (
    <ScreenFrame title="Salon LAN" fill>
      <LanPage />
    </ScreenFrame>
  )
}
