//apps\chat\src\lan\LanInspector.tsx
import type { LanRoomState } from '@attendancy/chat'
import { describeEvent, formatLatency, formatTime } from './format'
import type { LanSessionState } from './session'

// Ce qui se passe en interne, rien de plus : état, rôle, adresse, pairs, historique rattrapé,
// compteurs, délai de confirmation, et un journal court (les 50 derniers événements).

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-foreground/60">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}

export function LanInspector({ session, room }: { session: LanSessionState; room: LanRoomState | null }) {
  if (!room || !session.role) {
    return (
      <aside aria-label="Inspecteur" className="rounded-2xl bg-chat-surface-raised p-4 text-sm text-foreground/60 ring-1 ring-chat-divider">
        Ouvrez ou rejoignez un salon pour voir ce qui se passe.
      </aside>
    )
  }

  // Invité : le relais ne donne le nombre d'appareils qu'à l'entrée, on lit le dernier « welcome »
  const lastWelcome = [...room.journal].reverse().find((j) => j.event.kind === 'welcome')
  const peers =
    session.role === 'host'
      ? (session.hosting?.peers ?? null)
      : lastWelcome?.event.kind === 'welcome'
        ? lastWelcome.event.peers
        : null

  const { stats } = room
  const address =
    session.role === 'host'
      ? `${session.hosting?.addresses[0] ?? '?'}:${session.hosting?.port ?? '?'}`
      : (session.target ?? '?')

  return (
    <aside aria-label="Inspecteur" className="flex flex-col gap-4">
      <section aria-labelledby="lan-inspect-state" className="flex flex-col gap-2 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider">
        <h2 id="lan-inspect-state" className="text-base font-semibold text-foreground">
          Connexion
        </h2>
        <dl className="flex flex-col gap-1 text-sm">
          <Row label="Rôle" value={session.role === 'host' ? 'Hôte' : 'Invité'} />
          <Row label="Transport" value={session.role === 'host' ? 'local (même appareil)' : 'réseau (WebSocket)'} />
          <Row label="Adresse" value={address} />
          <Row
            label={session.role === 'host' ? 'Appareils connectés' : "Appareils à l'entrée"}
            value={peers === null ? '–' : String(peers)}
          />
          <Row label="Historique" value={room.omitted > 0 ? `${room.omitted} message(s) non reçu(s)` : 'complet'} />
        </dl>
      </section>

      <section aria-labelledby="lan-inspect-counts" className="flex flex-col gap-2 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider">
        <h2 id="lan-inspect-counts" className="text-base font-semibold text-foreground">
          Messages
        </h2>
        <dl className="flex flex-col gap-1 text-sm">
          <Row label="Envoyés (confirmés)" value={String(stats.sent)} />
          <Row label="Reçus" value={String(stats.received)} />
          <Row label="Refusés" value={String(stats.failed)} />
          <Row label="Confirmation : dernier" value={formatLatency(stats.ackLatency.last)} />
          <Row label="Confirmation : moyenne" value={formatLatency(stats.ackLatency.average)} />
        </dl>
      </section>

      <details open className="flex flex-col gap-2 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider">
        <summary className="cursor-pointer text-base font-semibold text-foreground">Journal</summary>
        {room.journal.length === 0 ? (
          <p className="text-xs text-foreground/60">Rien pour l&apos;instant.</p>
        ) : (
          <ol className="flex max-h-72 flex-col gap-1 overflow-y-auto text-xs">
            {[...room.journal].reverse().map((entry, i) => {
              const line = describeEvent(entry.event)
              return (
                <li key={`${entry.at}-${i}`} className="flex gap-2">
                  <span className="shrink-0 text-foreground/60">{formatTime(entry.at)}</span>
                  <span aria-hidden className="shrink-0">
                    {line.mark}
                  </span>
                  <span>{line.text}</span>
                </li>
              )
            })}
          </ol>
        )}
      </details>
    </aside>
  )
}
