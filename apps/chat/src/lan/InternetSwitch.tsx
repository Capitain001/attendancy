//apps\chat\src\lan\InternetSwitch.tsx
import { setInternetEnabled, useInternetEnabled } from '@attendancy/cache'
import { card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'

// Interrupteur Internet : coupe les requêtes de l'application (serveur, Supabase, temps réel),
// pas le réseau local. Contrôle natif : une case à cocher avec le rôle « switch ».
export function InternetSwitch() {
  const enabled = useInternetEnabled()

  return (
    <section aria-labelledby="lan-internet" className={cn(card.soft, 'flex flex-col gap-2')}>
      <h2 id="lan-internet" className={typography.h6}>
        Internet
      </h2>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => setInternetEnabled(e.target.checked)}
          className="size-4"
        />
        <span className={cn(typography.small, 'font-medium')}>
          Utiliser Internet : {enabled ? 'activé' : 'désactivé'}
        </span>
      </label>
      <p className={cn(typography.xsmall, 'text-foreground/70')}>
        {enabled
          ? "L'application échange avec le serveur comme d'habitude."
          : "Mode hors ligne : l'application n'envoie plus aucune requête au serveur. Le chat en ligne garde ses messages en attente et les envoie au retour d'Internet. Le salon local n'est pas concerné."}
      </p>
      <p className={cn(typography.xsmall, 'text-foreground/60')}>
        Cet interrupteur coupe l&apos;application, pas l&apos;appareil : le système ou une autre application peuvent
        encore utiliser Internet.
      </p>
    </section>
  )
}
