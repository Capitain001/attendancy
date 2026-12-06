//apps/chat/src/lan/BridgePanel.tsx
import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, Cable } from 'lucide-react'
import { setBridgeEnabled } from './bridge'
import { useBridge } from './useBridge'
import { ToggleSwitch } from '../components/ui/ToggleSwitch'

// Pont entre réseaux : relie le salon local de la séance au serveur central, dans les deux sens.
// Interrupteur propre au pont (Internet reste coupé par InternetSwitch, qui met le pont en pause).
// Contrôle natif : une case à cocher avec le rôle « switch » (ToggleSwitch).

// Volume en octets, affiché en o, Ko ou Mo
const formatVolume = (volume: number) =>
  volume < 1024
    ? `${volume} o`
    : volume < 1024 * 1024
      ? `${(volume / 1024).toFixed(1)} Ko`
      : `${(volume / 1024 / 1024).toFixed(1)} Mo`

// Une tuile de chiffres : sens du transfert, volume, puis le détail en une ligne
function Tile({
  icon,
  title,
  volume,
  children,
}: {
  icon: ReactNode
  title: string
  volume: number
  children: ReactNode
}) {
  return (
    <div className="rounded-xl bg-chat-row-hover p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground/65">
        {icon}
        {title}
      </p>
      <p className="mt-1 text-xl font-semibold text-foreground">{formatVolume(volume)}</p>
      <div className="mt-1 text-xs text-foreground/65">{children}</div>
    </div>
  )
}

export function BridgePanel() {
  const { enabled, phase, down, up } = useBridge()

  // Le libellé garde la raison d'un arrêt : Internet coupé, ou aucune séance locale ouverte
  const status = !enabled
    ? 'désactivé'
    : phase === 'paused'
      ? 'en pause : Internet est désactivé'
      : phase === 'active'
        ? 'actif'
        : "en attente d'une séance locale ouverte"

  return (
    <section
      aria-labelledby="lan-bridge"
      className="flex flex-col gap-3 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider"
    >
      <h2 id="lan-bridge" className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Cable className="size-4 text-foreground/70" aria-hidden />
        Pont vers le serveur
      </h2>
      <ToggleSwitch checked={enabled} onChange={setBridgeEnabled} label={`Pont : ${status}`} />
      <p className="text-sm text-foreground/70">
        Le pont recopie dans la séance locale les messages du serveur, et sur le serveur les messages signés reçus
        du réseau local. Il consomme des données Internet.
      </p>

      {/* Volumes de la séance du pont (remis à zéro à chaque démarrage) */}
      <div className="grid grid-cols-2 gap-2">
        <Tile icon={<ArrowDown className="size-3.5" aria-hidden />} title="Reçu du serveur" volume={down.volume}>
          {down.posted} nouveau(x) sur {down.fetched} lu(s)
        </Tile>
        <Tile icon={<ArrowUp className="size-3.5" aria-hidden />} title="Envoyé au serveur" volume={up.volume}>
          {up.done} enregistré(s) sur {up.sent} envoi(s)
        </Tile>
      </div>

      {/* File montante : ce qui attend, et ce qui n'est pas parti (jamais silencieux) */}
      <ul className="flex flex-col gap-1 text-sm text-foreground/75">
        <li>{up.queued} message(s) en attente d&apos;envoi</li>
        {up.skipped > 0 && <li>{up.skipped} message(s) non signé(s) non transmis</li>}
        {up.dropped > 0 && (
          <li role="alert" className="font-medium text-destructive">
            {up.dropped} message(s) refusé(s) par le serveur
          </li>
        )}
        {up.evicted > 0 && (
          <li role="alert" className="font-medium text-destructive">
            {up.evicted} message(s) perdu(s) (file pleine)
          </li>
        )}
      </ul>

      {down.problem || up.problem ? (
        <p className="rounded-xl bg-chat-row-active px-3 py-2 text-sm text-foreground" role="status">
          {down.problem ? `Lecture : ${down.problem}. ` : ''}
          {up.problem ? `Envoi : ${up.problem}.` : ''}
        </p>
      ) : null}
    </section>
  )
}
