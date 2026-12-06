//apps\chat\src\lan\InternetSwitch.tsx
import { Globe } from 'lucide-react'
import { setInternetEnabled, useInternetEnabled } from '@attendancy/cache'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'

// Interrupteur Internet : coupe les requêtes de l'application (serveur, Supabase, temps réel),
// pas le réseau local. Contrôle natif : une case à cocher avec le rôle « switch » (ToggleSwitch).
export function InternetSwitch() {
  const enabled = useInternetEnabled()

  return (
    <section
      aria-labelledby="lan-internet"
      className="flex flex-col gap-3 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider"
    >
      <h2 id="lan-internet" className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Globe className="size-4 text-foreground/70" aria-hidden />
        Internet
      </h2>
      <ToggleSwitch
        checked={enabled}
        onChange={setInternetEnabled}
        label={`Utiliser Internet : ${enabled ? 'activé' : 'désactivé'}`}
      />
      <p className="text-sm text-foreground/70">
        {enabled
          ? "L'application échange avec le serveur comme d'habitude."
          : "Mode hors ligne : l'application n'envoie plus aucune requête au serveur. Le chat en ligne garde ses messages en attente et les envoie au retour d'Internet. Le salon local n'est pas concerné."}
      </p>
      <p className="text-xs text-foreground/55">
        Cet interrupteur coupe l&apos;application, pas l&apos;appareil : le système ou une autre application peuvent
        encore utiliser Internet.
      </p>
    </section>
  )
}
