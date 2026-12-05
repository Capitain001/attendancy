//apps/chat/src/lan/BridgePanel.tsx
import { card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { setBridgeEnabled } from './bridge'
import { useBridge } from './useBridge'

// Pont entre réseaux : relie le salon local de la séance au serveur central, dans les deux sens.
// Interrupteur propre au pont (Internet reste coupé par InternetSwitch, qui met le pont en pause).
// Contrôle natif : une case à cocher avec le rôle « switch ».

// Volume en octets, affiché en o, Ko ou Mo
const formatVolume = (volume: number) =>
  volume < 1024
    ? `${volume} o`
    : volume < 1024 * 1024
      ? `${(volume / 1024).toFixed(1)} Ko`
      : `${(volume / 1024 / 1024).toFixed(1)} Mo`

export function BridgePanel() {
  const { enabled, phase, down, up } = useBridge()

  const status = !enabled
    ? 'désactivé'
    : phase === 'paused'
      ? 'en pause : Internet est désactivé'
      : phase === 'active'
        ? 'actif'
        : "en attente d'une séance locale ouverte"

  return (
    <section aria-labelledby="lan-bridge" className={cn(card.soft, 'flex flex-col gap-2')}>
      <h2 id="lan-bridge" className={typography.h6}>
        Pont vers le serveur
      </h2>
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => setBridgeEnabled(e.target.checked)}
          className="size-4"
        />
        <span className={cn(typography.small, 'font-medium')}>Pont : {status}</span>
      </label>
      <p className={cn(typography.xsmall, 'text-foreground/70')}>
        Le pont recopie dans la séance locale les messages du serveur, et sur le serveur les messages signés reçus
        du réseau local. Il consomme des données Internet.
      </p>
      <p className={cn(typography.xsmall, 'text-foreground/70')}>
        Reçu du serveur : {down.posted} nouveau(x) sur {down.fetched} lu(s) ({formatVolume(down.volume)}).
      </p>
      <p className={cn(typography.xsmall, 'text-foreground/70')}>
        Envoyé au serveur : {up.done} enregistré(s) sur {up.sent} envoi(s), {up.queued} en attente (
        {formatVolume(up.volume)}).
        {up.skipped > 0 ? ` ${up.skipped} message(s) non signé(s) non transmis.` : ''}
        {up.dropped > 0 ? ` ${up.dropped} refusé(s) par le serveur.` : ''}
        {up.evicted > 0 ? ` ${up.evicted} perdu(s) (file pleine).` : ''}
      </p>
      {down.problem || up.problem ? (
        <p className={cn(typography.xsmall, 'text-foreground/70')} role="status">
          {down.problem ? `Lecture : ${down.problem}. ` : ''}
          {up.problem ? `Envoi : ${up.problem}.` : ''}
        </p>
      ) : null}
    </section>
  )
}
