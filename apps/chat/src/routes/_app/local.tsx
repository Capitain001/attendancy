//apps/chat/src/routes/_app/local.tsx
import { useMemo } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { isTauri } from '@tauri-apps/api/core'
import { useAuthUser } from '@attendancy/auth'
import { LanPanel } from '@/modules/chat/lan/LanPanel'
import { BridgePanel } from '../../lan/BridgePanel'
import { tauriHub } from '../../native/host'
import { useLocalHost } from '../../native/LocalHostProvider'

export const Route = createFileRoute('/_app/local')({
  component: LocalPage,
})

// Hors Tauri (vite seul), pas de relais à ouvrir : seule la partie « rejoindre » s'affiche
const hub = isTauri() ? tauriHub : undefined

function LocalPage() {
  const user = useAuthUser()
  // Le transport local de l'hôte est géré par le layout : il vit aussi longtemps que le relais,
  // pas que cette page. Ici on ne fait que le rattacher à l'ouverture et le détacher à la
  // fermeture de la séance.
  const localHost = useLocalHost()
  const userId = user?.id

  // Réglages du relais. Le profil métier (buildHostOptions : classe, salle, DM) s'y ajoutera
  // quand les membres des canaux seront disponibles ici ; l'hôte, lui, est déjà connu.
  const hostStartOptions = useMemo(() => (userId ? { hostUserId: userId } : undefined), [userId])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-xl px-6 pt-4">
        <Link
          to="/channels"
          className="inline-flex items-center text-sm text-foreground/70 hover:text-foreground"
        >
          ← Canaux
        </Link>
      </div>
      <LanPanel
        hub={hub}
        hostStartOptions={hostStartOptions}
        onHostStarted={localHost?.attach}
        onHostStopped={localHost?.detach}
      />
      {/* Le pont n'existe que là où le relais existe : dans l'application */}
      {hub ? (
        <div className="mx-auto w-full max-w-xl px-6 pb-6">
          <BridgePanel />
        </div>
      ) : null}
    </div>
  )
}
