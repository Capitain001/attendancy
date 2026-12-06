//apps\chat\src\lan\LanPage.tsx
import { useEffect, useState, type FormEvent } from 'react'
import { useAuthUser } from '@attendancy/auth'
import { describeLan } from '@attendancy/ui'
import { button, card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { ROOM_PORT } from './constants'
import type { DiscoveryState } from './discovery-controller'
import { InternetSwitch } from './InternetSwitch'
import { LanInspector } from './LanInspector'
import { LanTimeline } from './LanTimeline'
import { LocalNetworkNotice } from './LocalNetworkNotice'
import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
import { tauriKeepAliveStatus, tauriOpenBatterySettings, type KeepAliveStatus } from '../native/keepalive'
import { canDiscover, canHost, isAndroid, lanSession, type LanSessionState } from './session'
import { useLanSession, useRoomState } from './useLan'

// Page /lan : le salon LAN seul, sans le chat en ligne. Hors du layout `_app` : ni
// ChatSyncProvider, ni liste de canaux, ni outbox. Elle ne demande aucune session.

const FIELD =
  'h-9 w-full rounded-md border border-foreground/20 bg-background px-3 text-sm disabled:opacity-60'

export function LanPage() {
  const user = useAuthUser()
  const session = useLanSession()
  const room = useRoomState(session.room)

  // Le compte ne fournit que le nom proposé : l'identité du salon est celle de l'appareil
  const accountName = user && 'name' in user ? ((user as { name?: string | null }).name ?? null) : null
  const [name, setName] = useState(() => initialName(accountName))
  const [address, setAddress] = useState(() => readLastAddress() ?? '')

  // Reprise : relais du salon resté ouvert (rechargement), ou séance /local qui l'occupe
  useEffect(() => {
    void lanSession.inspect(resolveIdentity(name))
    // une seule fois à l'ouverture de la page : le nom choisi ensuite ne relance rien
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Recherche des salons : seulement quand rien n'est ouvert, et jamais en arrière-plan. Elle
  // s'arrête à l'ouverture ou à l'adhésion d'un salon, et à la sortie de la page.
  const phase = session.phase
  useEffect(() => {
    if (phase !== 'idle') return
    lanSession.discover()
    return () => lanSession.stopDiscovery()
  }, [phase])

  const view = describeLan(room?.status ?? 'idle', room?.failure ?? null)

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className={typography.h5}>Réseau local</h1>
          <p role="status" className={cn(typography.small, 'flex items-center gap-2 font-medium')}>
            <span
              aria-hidden
              className={cn(
                'inline-block size-2.5 shrink-0 rounded-full border-2',
                view.tone === 'on' && 'border-primary bg-primary',
                view.tone === 'wait' && 'border-dashed border-foreground/60',
                view.tone === 'error' && 'border-destructive bg-destructive',
                view.tone === 'off' && 'border-foreground/60',
              )}
            />
            {view.label}
          </p>
        </div>
        {view.detail && (
          <p role="alert" className={cn(typography.small, 'text-destructive')}>
            {view.detail}
          </p>
        )}

        <InternetSwitch />

        <Controls
          session={session}
          name={name}
          onName={setName}
          address={address}
          onAddress={setAddress}
        />

        <LanTimeline messages={room?.messages ?? []} onRetry={(id) => void lanSession.retry(id)} />
        <Composer disabled={!session.room} />
      </div>

      <LanInspector session={session} room={room} />
    </div>
  )
}

function Controls({
  session,
  name,
  onName,
  address,
  onAddress,
}: {
  session: LanSessionState
  name: string
  onName: (name: string) => void
  address: string
  onAddress: (address: string) => void
}) {
  const active = session.phase === 'active'
  const busy = session.phase === 'starting'

  function join(e: FormEvent) {
    e.preventDefault()
    lanSession.join(resolveIdentity(name), address)
  }

  return (
    <section aria-labelledby="lan-config" className={cn(card.soft, 'flex flex-col gap-4')}>
      <h2 id="lan-config" className={typography.h6}>
        Configuration
      </h2>

      <label className="flex flex-col gap-1">
        <span className={cn(typography.small, 'font-medium')}>Nom affiché</span>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          disabled={active || busy}
          maxLength={100}
          className={FIELD}
        />
        <span className={cn(typography.xsmall, 'text-foreground/60')}>
          Déclaré par cet appareil : les autres ne peuvent pas le vérifier. Les appareils du réseau le voient
          aussi dans l&apos;annonce du salon.
        </span>
      </label>

      {!active && (
        <>
          {canDiscover && <LocalNetworkNotice />}
          {canHost && (
            <div className="flex flex-col gap-2">
              <h3 className={cn(typography.small, 'font-medium')}>Héberger le salon</h3>
              {session.foreignRelay ? (
                <>
                  <p className={cn(typography.small, 'text-foreground/70')}>
                    Une séance ouverte depuis la page Local occupe le relais de cette application. Fermez-la pour
                    ouvrir le salon.
                  </p>
                  <button
                    type="button"
                    onClick={() => void lanSession.closeForeignRelay()}
                    className={cn(button.secondary, 'self-start')}
                  >
                    Fermer la séance Local
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void lanSession.host(resolveIdentity(name))}
                  className={cn(button.primary, 'self-start')}
                >
                  {busy ? 'Ouverture…' : 'Ouvrir le salon'}
                </button>
              )}
            </div>
          )}

          {canDiscover && (
            <FoundRooms
              discovery={session.discovery}
              disabled={busy}
              onJoin={(host, port) => lanSession.join(resolveIdentity(name), `${host}:${port}`)}
            />
          )}

          <form onSubmit={join} className="flex flex-col gap-2">
            <h3 className={cn(typography.small, 'font-medium')}>Rejoindre par adresse</h3>
            <label className="flex flex-col gap-1">
              <span className={cn(typography.xsmall, 'text-foreground/60')}>
                Adresse de l&apos;hôte (affichée sur son écran)
              </span>
              <input
                value={address}
                onChange={(e) => onAddress(e.target.value)}
                placeholder={`192.168.1.20:${ROOM_PORT}`}
                inputMode="decimal"
                autoComplete="off"
                className={FIELD}
              />
            </label>
            <button type="submit" disabled={busy || !address.trim()} className={cn(button.primary, 'self-start')}>
              Rejoindre
            </button>
          </form>
        </>
      )}

      {active && (
        <div className="flex flex-col gap-2">
          {session.role === 'host' && session.hosting ? (
            <>
              <p className={cn(typography.small, 'text-foreground/70')}>
                Salon ouvert et annoncé sur le réseau : les autres appareils le voient dans leur liste. Sinon, ils
                saisissent l&apos;une de ces adresses :
              </p>
              <ul className={cn(typography.small, 'flex flex-col gap-1 font-mono')}>
                {session.hosting.addresses.map((a) => (
                  <li key={a} className="select-all">
                    {a}:{session.hosting?.port}
                  </li>
                ))}
              </ul>
              {isAndroid ? (
                <>
                  <p className={cn(typography.xsmall, 'text-foreground/60')}>
                    Le salon reste ouvert en arrière-plan tant qu&apos;il n&apos;est pas fermé. Une notification l&apos;indique si
                    les notifications sont autorisées.
                  </p>
                  <KeepAliveNotice />
                </>
              ) : (
                <p className={cn(typography.xsmall, 'text-foreground/60')}>
                  Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
                  (réseau privé).
                </p>
              )}
            </>
          ) : (
            <p className={cn(typography.small, 'text-foreground/70')}>Salon rejoint : {session.target}</p>
          )}
          <button type="button" onClick={() => void lanSession.leave()} className={cn(button.secondary, 'self-start')}>
            {session.role === 'host' ? 'Fermer le salon' : 'Quitter'}
          </button>
        </div>
      )}

      {session.problem && (
        <p role="alert" className={cn(typography.small, 'text-destructive')}>
          {session.problem.message}
        </p>
      )}
    </section>
  )
}

// Salons annoncés sur le réseau. Le repli (saisie d'une adresse) est toujours juste en dessous :
// certains réseaux bloquent la recherche automatique (Wi-Fi qui isole les appareils entre eux).
function FoundRooms({
  discovery,
  disabled,
  onJoin,
}: {
  discovery: DiscoveryState
  disabled: boolean
  onJoin: (host: string, port: number) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className={cn(typography.small, 'font-medium')}>Salons trouvés sur le réseau</h3>

      {discovery.problem && (
        <p role="alert" className={cn(typography.small, 'text-destructive')}>
          {discovery.problem.message} Saisissez l&apos;adresse de l&apos;hôte ci-dessous.
        </p>
      )}

      {!discovery.problem && discovery.rooms.length === 0 && (
        <p role="status" className={cn(typography.xsmall, 'text-foreground/60')}>
          {discovery.running
            ? "Aucun salon trouvé pour l'instant. Si l'hôte a bien ouvert le sien, votre réseau bloque peut-être la recherche automatique : saisissez son adresse ci-dessous."
            : 'Recherche en cours…'}
        </p>
      )}

      {discovery.rooms.length > 0 && (
        <ul className="flex flex-col gap-2">
          {discovery.rooms.map((r) => (
            <li
              key={`${r.host}:${r.port}`}
              className="flex items-center justify-between gap-3 rounded-md border border-foreground/10 px-3 py-2"
            >
              <span className={cn(typography.small, 'flex min-w-0 flex-col')}>
                <span className="truncate font-medium">{r.name}</span>
                <span className="font-mono text-xs text-foreground/60">
                  {r.host}:{r.port}
                </span>
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onJoin(r.host, r.port)}
                className={cn(button.primary, 'shrink-0')}
              >
                Rejoindre
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Composer({ disabled }: { disabled: boolean }) {
  const [text, setText] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setText('')
    void lanSession.send(content)
  }

  // Envoyer reste possible hors connexion : le message échoue avec sa raison et se renvoie,
  // ce qui montre précisément ce qui se passe
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled}
        placeholder={disabled ? 'Ouvrez ou rejoignez un salon' : 'Écrire un message…'}
        aria-label="Message"
        className={FIELD}
      />
      <button type="submit" disabled={disabled || !text.trim()} className={button.primary}>
        Envoyer
      </button>
    </form>
  )
}

function KeepAliveNotice() {
  const [status, setStatus] = useState<KeepAliveStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  useEffect(() => {
    const refresh = async () => {
      try {
        const next = await tauriKeepAliveStatus()
        if (!next) {
          setStatus(null)
          setStatusError("L'état du service de maintien Android est indisponible.")
          return
        }
        setStatus(next)
        setStatusError(null)
      } catch (error) {
        setStatus(null)
        setStatusError(error instanceof Error ? error.message : String(error))
      }
    }
    void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  async function openBatterySettings() {
    setSettingsError(null)
    try {
      await tauriOpenBatterySettings()
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : String(error))
    }
  }

  if (statusError) {
    return (
      <p role="alert" className={cn(typography.xsmall, 'text-destructive')}>
        Impossible de lire l&apos;état du service de maintien : {statusError}
      </p>
    )
  }
  if (!status) return null

  return (
    <>
      {!status.running && (
        <p role="alert" className={cn(typography.xsmall, 'text-destructive')}>
          Le maintien en arrière-plan n&apos;a pas démarré : gardez l&apos;application ouverte au premier plan.
        </p>
      )}
      {status.running && !status.notificationsEnabled && (
        <p className={cn(typography.xsmall, 'text-foreground/60')}>
          Notifications refusées : le salon reste ouvert, mais sans notification visible. Autorisez-les dans les
          réglages du téléphone pour voir son état.
        </p>
      )}
      {status.running && status.batteryOptimized && (
        <div className="flex flex-col gap-2">
          <p className={cn(typography.xsmall, 'text-foreground/60')}>
            Pour que le salon tienne écran éteint longtemps, retirez l&apos;optimisation de batterie de cette
            application.
          </p>
          <button type="button" onClick={() => void openBatterySettings()} className={cn(button.secondary, 'self-start')}>
            Réglages de la batterie
          </button>
          {settingsError && (
            <p role="alert" className={cn(typography.xsmall, 'text-destructive')}>
              Impossible d&apos;ouvrir les réglages de batterie : {settingsError}
            </p>
          )}
        </div>
      )}
    </>
  )
}
