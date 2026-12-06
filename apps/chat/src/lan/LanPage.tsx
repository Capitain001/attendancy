//apps\chat\src\lan\LanPage.tsx
import { useEffect, useState, type FormEvent } from 'react'
import { Radio, Search, Send, SlidersHorizontal, Users, X } from 'lucide-react'
import { useAuthUser } from '@attendancy/auth'
import { describeLan } from '@attendancy/ui'
import { chat } from '@attendancy/ui/styles/ui/chat'
import { cn } from '@/lib/utils'
import { ROOM_PORT } from './constants'
import type { DiscoveryState } from './discovery-controller'
import { InternetSwitch } from './InternetSwitch'
import { LanInspector } from './LanInspector'
import { LanTimeline } from './LanTimeline'
import { HOSTING_NOTE_TEXT, type HostingNote } from './lan-capabilities'
import { LocalNetworkNotice } from './LocalNetworkNotice'
import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
import { tauriKeepAliveStatus, tauriOpenBatterySettings, type KeepAliveStatus } from '../native/keepalive'
import { RoomQr } from './RoomQr'
import { lanSession, type LanSessionState } from './session'
import { useLanSession, useRoomState } from './useLan'

// Page /lan : le salon LAN seul, sans le chat en ligne. Hors du layout `_app` : ni
// ChatSyncProvider, ni liste de canaux, ni outbox. Elle ne demande aucune session.
// Deux états visuels : réglage (héberger, rejoindre) tant que rien n'est ouvert, puis
// conversation plein format avec un panneau « Détails » (inviter, Internet, inspecteur).

const FIELD =
  'h-11 w-full rounded-xl bg-chat-surface-raised px-3 text-sm text-foreground ring-1 ring-chat-divider placeholder:text-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60'
const BUTTON_PRIMARY =
  'inline-flex min-h-chat-touch items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-all hover:shadow-[0_0_0_3px_var(--color-fill-subtle)] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const BUTTON_SECONDARY =
  'inline-flex min-h-chat-touch items-center justify-center self-start rounded-xl bg-chat-row-hover px-4 text-sm font-medium text-foreground transition-colors hover:bg-chat-row-active disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const CARD = 'flex flex-col gap-3 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider'

export function LanPage() {
  const user = useAuthUser()
  const session = useLanSession()
  const room = useRoomState(session.room)

  // Le compte ne fournit que le nom proposé : l'identité du salon est celle de l'appareil
  const accountName = user && 'name' in user ? ((user as { name?: string | null }).name ?? null) : null
  const [name, setName] = useState(() => initialName(accountName))
  const [address, setAddress] = useState(() => readLastAddress() ?? '')
  const [showDetails, setShowDetails] = useState(false)

  // Reprise : relais du salon resté ouvert (rechargement), ou séance /local qui l'occupe
  useEffect(() => {
    void lanSession.inspect(resolveIdentity(name))
    // une seule fois à l'ouverture de la page : le nom choisi ensuite ne relance rien
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Recherche des salons : seulement quand rien n'est ouvert, et jamais en arrière-plan. Elle
  // s'arrête à l'ouverture ou à l'adhésion d'un salon, et à la sortie de la page.
  const phase = session.phase
  const canDiscover = session.capabilities.canDiscover
  useEffect(() => {
    if (phase !== 'idle' || !canDiscover) return
    lanSession.discover()
    return () => lanSession.stopDiscovery()
  }, [phase, canDiscover])

  const active = phase === 'active'
  const isHost = active && session.role === 'host'

  // L'hôte qui vient d'ouvrir le salon a besoin de l'adresse tout de suite : on ouvre les détails
  useEffect(() => {
    if (isHost) setShowDetails(true)
  }, [isHost])
  // Salon fermé : le panneau n'a plus d'objet
  useEffect(() => {
    if (!active) setShowDetails(false)
  }, [active])

  const view = describeLan(room?.status ?? 'idle', room?.failure ?? null)

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Bandeau d'état du salon : toujours là, dit l'état en texte et par un point */}
      <div className="flex min-h-12 shrink-0 items-center gap-3 border-b border-chat-divider px-4">
        <p role="status" className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-foreground">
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
          <span className="truncate">{view.label}</span>
        </p>
        {active && (
          <>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-pressed={showDetails}
              className={cn(chat.textButton, 'inline-flex items-center gap-1.5 text-sm', showDetails && 'bg-chat-row-active text-foreground')}
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              Détails
            </button>
            <button type="button" onClick={() => void lanSession.leave()} className={cn(chat.textButton, 'text-sm')}>
              {session.role === 'host' ? 'Fermer le salon' : 'Quitter'}
            </button>
          </>
        )}
      </div>
      {view.detail && (
        <p role="alert" className="border-b border-chat-divider bg-chat-row-active px-4 py-2 text-sm text-destructive">
          {view.detail}
        </p>
      )}

      {active ? (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <LanTimeline messages={room?.messages ?? []} onRetry={(id) => void lanSession.retry(id)} />
            <Composer disabled={!session.room} />
          </div>
          {showDetails && (
            <aside
              aria-label="Détails du salon"
              className="flex flex-col gap-4 overflow-y-auto bg-chat-surface p-4 max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-12 max-lg:z-20 lg:w-80 lg:shrink-0 lg:border-l lg:border-chat-divider"
            >
              <button
                type="button"
                onClick={() => setShowDetails(false)}
                aria-label="Fermer les détails"
                className={cn(chat.iconButton, 'self-end lg:hidden')}
              >
                <X className="size-4" aria-hidden />
              </button>
              <Invite session={session} />
              <InternetSwitch />
              <LanInspector session={session} room={room} />
            </aside>
          )}
        </div>
      ) : (
        <Setup session={session} name={name} onName={setName} address={address} onAddress={setAddress} />
      )}
    </div>
  )
}

// Réglage : rien n'est ouvert. Héberger, rejoindre un salon trouvé, ou saisir une adresse.
function Setup({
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
  const busy = session.phase === 'starting'
  const { canHost, canDiscover } = session.capabilities

  function join(e: FormEvent) {
    e.preventDefault()
    lanSession.join(resolveIdentity(name), address)
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 p-4 md:p-6">
        <section aria-labelledby="lan-config" className={CARD}>
          <h2 id="lan-config" className="text-base font-semibold text-foreground">
            Votre nom dans le salon
          </h2>
          <label className="flex flex-col gap-1.5">
            <span className="sr-only">Nom affiché</span>
            <input value={name} onChange={(e) => onName(e.target.value)} disabled={busy} maxLength={100} className={FIELD} />
            <span className="text-xs text-foreground/60">
              Déclaré par cet appareil : les autres ne peuvent pas le vérifier. Les appareils du réseau le voient
              aussi dans l&apos;annonce du salon.
            </span>
          </label>
          <LocalNetworkNotice />
        </section>

        {canHost && (
          <section aria-labelledby="lan-host" className={CARD}>
            <h2 id="lan-host" className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Radio className="size-4 text-foreground/70" aria-hidden />
              Héberger le salon
            </h2>
            {session.foreignRelay ? (
              <>
                <p className="text-sm text-foreground/70">
                  Une séance ouverte depuis la page Réseau occupe le relais de cette application. Fermez-la pour
                  ouvrir le salon.
                </p>
                <button type="button" onClick={() => void lanSession.closeForeignRelay()} className={BUTTON_SECONDARY}>
                  Fermer la séance Réseau
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-foreground/70">
                  Ouvrez un salon sur ce réseau : les autres appareils le verront dans leur liste.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void lanSession.host(resolveIdentity(name))}
                  className={cn(BUTTON_PRIMARY, 'self-start')}
                >
                  {busy ? 'Ouverture…' : 'Ouvrir le salon'}
                </button>
              </>
            )}
          </section>
        )}

        {canDiscover && (
          <FoundRooms
            discovery={session.discovery}
            disabled={busy}
            onJoin={(host, port) => lanSession.join(resolveIdentity(name), `${host}:${port}`)}
          />
        )}

        <form onSubmit={join} className={CARD}>
          <h2 className="text-base font-semibold text-foreground">Rejoindre par adresse</h2>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-foreground/60">Adresse de l&apos;hôte (affichée sur son écran)</span>
            <input
              value={address}
              onChange={(e) => onAddress(e.target.value)}
              placeholder={`192.168.1.20:${ROOM_PORT}`}
              inputMode="decimal"
              autoComplete="off"
              className={FIELD}
            />
          </label>
          <button type="submit" disabled={busy || !address.trim()} className={cn(BUTTON_PRIMARY, 'self-start')}>
            Rejoindre
          </button>
        </form>

        {session.problem && (
          <p role="alert" className="rounded-xl bg-chat-row-active px-4 py-3 text-sm text-destructive">
            {session.problem.message}
          </p>
        )}
      </div>
    </div>
  )
}

// Hôte : adresses à communiquer, QR de la meilleure adresse, consigne de la plateforme.
// Invité : le salon rejoint. Affiché dans le panneau Détails.
function Invite({ session }: { session: LanSessionState }) {
  const { hostingNote } = session.capabilities

  if (session.role !== 'host' || !session.hosting) {
    return (
      <section className={CARD}>
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Users className="size-4 text-foreground/70" aria-hidden />
          Salon rejoint
        </h2>
        <p className="text-sm text-foreground/70">{session.target}</p>
      </section>
    )
  }

  const best = `${session.hosting.addresses[0] ?? ''}:${session.hosting.port}`
  return (
    <section aria-labelledby="lan-invite" className={CARD}>
      <h2 id="lan-invite" className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Users className="size-4 text-foreground/70" aria-hidden />
        Inviter des appareils
      </h2>
      <p className="text-sm text-foreground/70">
        Salon ouvert et annoncé sur le réseau : les autres appareils le voient dans leur liste. Sinon, ils saisissent
        l&apos;une de ces adresses :
      </p>
      <ul className="flex flex-col gap-1 font-mono text-sm">
        {session.hosting.addresses.map((a) => (
          <li key={a} className="select-all">
            {a}:{session.hosting?.port}
          </li>
        ))}
      </ul>
      {session.hosting.addresses[0] && <RoomQr value={best} />}
      <HostingNoteSection note={hostingNote} />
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
    <section aria-labelledby="lan-found" className={CARD}>
      <h2 id="lan-found" className="flex items-center gap-2 text-base font-semibold text-foreground">
        <Search className="size-4 text-foreground/70" aria-hidden />
        Salons trouvés sur le réseau
      </h2>

      {discovery.problem && (
        <p role="alert" className="text-sm text-destructive">
          {discovery.problem.message} Saisissez l&apos;adresse de l&apos;hôte ci-dessous.
        </p>
      )}

      {!discovery.problem && discovery.rooms.length === 0 && (
        <p role="status" className="text-sm text-foreground/60">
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
              className="flex items-center justify-between gap-3 rounded-xl bg-chat-row-hover px-3 py-2"
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{r.name}</span>
                <span className="font-mono text-xs text-foreground/60">
                  {r.host}:{r.port}
                </span>
              </span>
              <button type="button" disabled={disabled} onClick={() => onJoin(r.host, r.port)} className={cn(BUTTON_PRIMARY, 'shrink-0')}>
                Rejoindre
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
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
    <form onSubmit={submit} className={chat.composer}>
      <div className={chat.composerBox}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          placeholder={disabled ? 'Ouvrez ou rejoignez un salon' : 'Écrire un message'}
          aria-label="Message"
          className={cn(chat.field, 'h-10 min-h-0 py-0 text-sm')}
        />
        <button type="submit" disabled={disabled || !text.trim()} aria-label="Envoyer" className={chat.sendButton}>
          <Send className="size-4" aria-hidden />
        </button>
      </div>
    </form>
  )
}

// Ce que l'hôte doit savoir pendant qu'il héberge : le texte vient de la plateforme (capacités)
function HostingNoteSection({ note }: { note: HostingNote | null }) {
  if (!note) return null
  return (
    <>
      <p className="text-xs text-foreground/60">{HOSTING_NOTE_TEXT[note]}</p>
      {note === 'keepAlive' && <KeepAliveNotice />}
    </>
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
      <p role="alert" className="text-xs text-destructive">
        Impossible de lire l&apos;état du service de maintien : {statusError}
      </p>
    )
  }
  if (!status) return null

  return (
    <>
      {!status.running && (
        <p role="alert" className="text-xs text-destructive">
          Le maintien en arrière-plan n&apos;a pas démarré : gardez l&apos;application ouverte au premier plan.
        </p>
      )}
      {status.running && !status.notificationsEnabled && (
        <p className="text-xs text-foreground/60">
          Notifications refusées : le salon reste ouvert, mais sans notification visible. Autorisez-les dans les
          réglages du téléphone pour voir son état.
        </p>
      )}
      {status.running && status.batteryOptimized && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-foreground/60">
            Pour que le salon tienne écran éteint longtemps, retirez l&apos;optimisation de batterie de cette
            application.
          </p>
          <button type="button" onClick={() => void openBatterySettings()} className={BUTTON_SECONDARY}>
            Réglages de la batterie
          </button>
          {settingsError && (
            <p role="alert" className="text-xs text-destructive">
              Impossible d&apos;ouvrir les réglages de batterie : {settingsError}
            </p>
          )}
        </div>
      )}
    </>
  )
}
