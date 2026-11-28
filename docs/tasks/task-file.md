Voici le lot complet. Rien n'est compilé. Un seul écart par rapport au plan : `host.ts` change aussi, d'une ligne. Son type de retour pour `current()` ne contenait pas `sessionId` et ne compilerait plus.

Les fichiers que je crée dans `apps/chat/src/native/` s'importent en relatif, pas avec `@/`. Tes routes importent `@/modules/chat/lan/LanPanel` et `@/hooks/...`, qui sont dans `apps/web`, donc `@/` pointe sans doute vers `apps/web/src`. Mon `@/native/host` de la livraison précédente aurait alors visé `apps/web/src/native/host`. Si tu l'as déjà importé ainsi dans un autre fichier, passe-le en relatif.

## `apps/chat/src-tauri/src/lan.rs`

```rust
//apps\chat\src-tauri\src\lan.rs
use std::collections::HashMap;
use std::sync::Mutex;

use chat_relay::{pick_addresses, Envelope, HostError, HostOptions, HostService, Iface};
use serde::{Deserialize, Serialize, Serializer};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::broadcast::{self, error::RecvError};

// Noms d'événements : identiques côté interface (src/native/host.ts)
const EVENT_MESSAGE: &str = "lan-host-message";
const EVENT_RESYNC: &str = "lan-host-resync";

/// Session en cours : le jeton et l'identifiant de séance (pour `lan_host_current`, afin que le
/// lien et le QR restent identiques tant que le relais reste ouvert), et la tâche qui relaie
/// les messages du réseau vers l'interface.
struct Session {
    token: String,
    session_id: String,
    pump: JoinHandle<()>,
}

/// État géré par Tauri : le service d'hébergement (un seul relais à la fois) et sa session.
#[derive(Default)]
pub struct LanState {
    service: HostService,
    session: Mutex<Option<Session>>,
}

/// Erreur transmise à l'interface sous la forme `{ code, message }`.
#[derive(Debug)]
pub enum LanError {
    Host(HostError),
    /// Aucune adresse joignable par les autres appareils : le code d'appairage serait inutilisable
    NoAddress,
}

impl From<HostError> for LanError {
    fn from(e: HostError) -> Self {
        Self::Host(e)
    }
}

impl LanError {
    fn code(&self) -> &'static str {
        match self {
            Self::Host(e) => e.code(),
            Self::NoAddress => "NoAddress",
        }
    }

    fn message(&self) -> String {
        match self {
            Self::Host(e) => e.to_string(),
            Self::NoAddress => {
                "Aucune adresse réseau locale : connectez l'appareil à un réseau Wi-Fi ou activez le partage de connexion."
                    .into()
            }
        }
    }
}

impl Serialize for LanError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        struct Dto {
            code: &'static str,
            message: String,
        }
        Dto {
            code: self.code(),
            message: self.message(),
        }
        .serialize(s)
    }
}

/// Options reçues de l'interface (HubStartOptions). `bind` n'y figure pas : toujours 0.0.0.0,
/// les autres appareils doivent pouvoir joindre l'hôte.
/// `session_id` naît à l'ouverture avec le jeton ; le relais n'en a pas besoin, il est seulement
/// gardé pour être rendu par `lan_host_current`.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartArgs {
    token: String,
    session_id: String,
    port: Option<u16>,
    host_user_id: Option<String>,
    members: Option<HashMap<String, Vec<String>>>,
    max_connections: Option<usize>,
    max_pending_hello: Option<usize>,
}

impl From<StartArgs> for HostOptions {
    fn from(a: StartArgs) -> Self {
        HostOptions {
            token: a.token,
            host_user_id: a.host_user_id,
            members: a.members,
            port: a.port.unwrap_or(0),
            bind: None,
            max_connections: a.max_connections,
            max_pending_hello: a.max_pending_hello,
        }
    }
}

/// `host` = la meilleure adresse ; `addresses` = tous les choix, la meilleure en premier.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartInfo {
    host: String,
    port: u16,
    addresses: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentInfo {
    host: String,
    port: u16,
    token: String,
    session_id: String,
    addresses: Vec<String>,
}

/// Adresses à publier, relues à chaque appel : le réseau peut changer entre deux (Wi-Fi perdu,
/// partage de connexion activé).
fn local_addresses() -> Vec<String> {
    let ifaces: Vec<Iface> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|i| match i.addr {
            if_addrs::IfAddr::V4(v4) => Some(Iface {
                name: i.name,
                ip: v4.ip,
            }),
            if_addrs::IfAddr::V6(_) => None,
        })
        .collect();
    pick_addresses(&ifaces)
        .into_iter()
        .map(|c| c.ip.to_string())
        .collect()
}

/// Relaie les messages acceptés depuis le réseau vers l'interface. Un récepteur en retard
/// (`Lagged`) a perdu des messages : on le dit à l'interface, qui relit l'instantané.
/// La tâche s'arrête seule quand le relais est fermé.
async fn pump_events(app: AppHandle, mut rx: broadcast::Receiver<Envelope>) {
    loop {
        match rx.recv().await {
            Ok(env) => {
                let _ = app.emit(EVENT_MESSAGE, env);
            }
            Err(RecvError::Lagged(_)) => {
                let _ = app.emit(EVENT_RESYNC, ());
            }
            Err(RecvError::Closed) => break,
        }
    }
}

#[tauri::command]
pub async fn lan_host_start(
    app: AppHandle,
    state: State<'_, LanState>,
    options: StartArgs,
) -> Result<StartInfo, LanError> {
    // Vérifié AVANT d'ouvrir le port : sans adresse joignable, rien à publier
    let addresses = local_addresses();
    let Some(host) = addresses.first().cloned() else {
        return Err(LanError::NoAddress);
    };

    let token = options.token.clone();
    let session_id = options.session_id.clone();
    let running = state.service.start(options.into()).await?;

    // S'abonne tout de suite : un `stop` concurrent rendrait NotRunning ici, et l'erreur remonte
    let rx = state.service.subscribe()?;
    let pump = tauri::async_runtime::spawn(pump_events(app, rx));

    let old = state.session.lock().unwrap().replace(Session {
        token,
        session_id,
        pump,
    });
    if let Some(old) = old {
        old.pump.abort();
    }

    Ok(StartInfo {
        host,
        port: running.port,
        addresses,
    })
}

/// Idempotent, comme `HostService::stop`.
#[tauri::command]
pub async fn lan_host_stop(state: State<'_, LanState>) -> Result<(), LanError> {
    state.service.stop().await;
    if let Some(session) = state.session.lock().unwrap().take() {
        session.pump.abort();
    }
    Ok(())
}

/// Relais déjà ouvert (retour sur la page, rechargement) : on retrouve son code, son jeton et
/// son identifiant de séance au lieu d'en relancer un.
#[tauri::command]
pub fn lan_host_current(state: State<'_, LanState>) -> Option<CurrentInfo> {
    let running = state.service.current()?;
    let (token, session_id) = {
        let guard = state.session.lock().unwrap();
        let session = guard.as_ref()?;
        (session.token.clone(), session.session_id.clone())
    };
    let addresses = local_addresses();
    let host = addresses
        .first()
        .cloned()
        .unwrap_or_else(|| running.host.clone());
    Some(CurrentInfo {
        host,
        port: running.port,
        token,
        session_id,
        addresses,
    })
}

/// Ok(true) = nouveau message, Ok(false) = déjà connu. Refus : `{ code }` = raison du relais
/// (`not_member`, `bad_content`, `channel_limit`...) ou `NotRunning`.
#[tauri::command]
pub fn lan_host_post(state: State<'_, LanState>, env: Envelope) -> Result<bool, LanError> {
    Ok(state.service.post(env)?)
}

#[tauri::command]
pub fn lan_host_snapshot(state: State<'_, LanState>) -> Result<Vec<Envelope>, LanError> {
    Ok(state.service.snapshot()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_erreur_est_transmise_sous_la_forme_code_message() {
        let v = serde_json::to_value(LanError::from(HostError::NotRunning)).unwrap();
        assert_eq!(v["code"], "NotRunning");
        assert!(!v["message"].as_str().unwrap().is_empty());

        let v = serde_json::to_value(LanError::NoAddress).unwrap();
        assert_eq!(v["code"], "NoAddress");
    }

    #[test]
    fn un_refus_du_relais_garde_sa_raison_comme_code() {
        // Le transport local de l'hôte lit ce code pour distinguer un refus de message d'une panne
        let v = serde_json::to_value(LanError::from(HostError::Rejected("not_member"))).unwrap();
        assert_eq!(v["code"], "not_member");
    }

    #[test]
    fn start_args_lit_les_cles_en_camel_case() {
        let a: StartArgs = serde_json::from_str(
            r#"{"token":"t","sessionId":"s","hostUserId":"prof","maxPendingHello":8}"#,
        )
        .unwrap();
        assert_eq!(a.session_id, "s");
        assert_eq!(a.host_user_id.as_deref(), Some("prof"));
        assert_eq!(a.max_pending_hello, Some(8));
    }

    #[test]
    fn current_info_ecrit_session_id_en_camel_case() {
        let v = serde_json::to_value(CurrentInfo {
            host: "192.168.1.20".into(),
            port: 4000,
            token: "t".into(),
            session_id: "s".into(),
            addresses: vec!["192.168.1.20".into()],
        })
        .unwrap();
        assert_eq!(v["sessionId"], "s");
        assert!(v.get("session_id").is_none(), "pas de clé en snake_case");
    }

    #[test]
    fn start_info_ecrit_ses_cles_en_camel_case() {
        let v = serde_json::to_value(StartInfo {
            host: "192.168.1.20".into(),
            port: 4000,
            addresses: vec![],
        })
        .unwrap();
        assert_eq!(v["port"], 4000);
        assert!(v["addresses"].is_array());
    }
}
```

## `packages/ui/src/components/chat/lan/HostLan.tsx`

```tsx
// packages/ui/src/components/chat/lan/HostLan.tsx
//(contient HubController, les options de start et le composant HostLan)
'use client'

import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { encodePairing } from '@attendancy/chat'
import { cn } from '../../../lib/utils'
import { button, typography } from '../../../styles/ui'
import { chat } from '../../../styles/ui/chat'
import { randomToken } from './lan-status'

// Frontière avec la couche native (Tauri) : lance le relais (crates/chat/relay) et connaît
// les adresses locales de l'appareil, que le navigateur ne peut pas obtenir.
export type HubStartOptions = {
  token: string
  // Identifiant de la séance : naît à l'ouverture du relais, avec le jeton, et vit aussi
  // longtemps que lui (la couche native le garde). Le lien et le QR restent donc identiques
  // quand on quitte la page puis qu'on y revient.
  sessionId: string
  port?: number
  // Réglages du profil métier (buildHostOptions), transmis tels quels au relais
  hostUserId?: string
  members?: Record<string, string[]>
  maxConnections?: number
  maxPendingHello?: number
}

// `host` = la meilleure adresse ; `addresses` = tous les choix quand l'appareil en a plusieurs
// (Wi-Fi + partage de connexion, par exemple), la meilleure en premier.
export type HubInfo = { host: string; port: number; addresses?: string[] }

export interface HubController {
  start(options: HubStartOptions): Promise<HubInfo>
  stop(): Promise<void>
  // Relais déjà lancé (retour sur la page) : on retrouve son code, son jeton et son identifiant
  // de séance au lieu d'en relancer un
  current(): Promise<(HubInfo & { token: string; sessionId: string }) | null>
}

type Running = HubInfo & { token: string; sessionId: string }

interface HostLanProps {
  hub: HubController
  // Réglages du relais calculés par l'app (profil métier) ; le jeton et l'identifiant de
  // séance sont ajoutés ici
  startOptions?: Omit<HubStartOptions, 'token' | 'sessionId'>
  // Prévenu quand le relais est ouvert OU retrouvé en revenant sur la page : l'appelant doit
  // être idempotent. L'hôte n'y rejoint PAS son propre relais comme client (son identité y est
  // réservée) : il passe par le transport local.
  onStarted?: (info: { host: string; port: number }) => void
  onStopped: () => void
}

export function HostLan({ hub, startOptions, onStarted, onStopped }: HostLanProps) {
  const [running, setRunning] = useState<Running | null>(null)
  // Adresse choisie pour le QR ; null = la meilleure (running.host)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    void hub.current().then((current) => {
      if (cancelled || !current) return
      setRunning(current)
      // Le relais tourne déjà : le transport local de l'hôte doit être rattaché (onStarted idempotent)
      onStarted?.({ host: current.host, port: current.port })
    })
    return () => {
      cancelled = true
    }
    // onStarted volontairement absent : on ne relit pas le relais à chaque rendu du parent
  }, [hub]) // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    setBusy(true)
    setError(null)
    try {
      const token = randomToken()
      const sessionId = crypto.randomUUID()
      const info = await hub.start({ ...startOptions, token, sessionId })
      setRunning({ ...info, token, sessionId })
      setChosen(null)
      onStarted?.({ host: info.host, port: info.port })
    } catch (e) {
      console.error('Démarrage du relais local impossible:', e)
      setError('Impossible de démarrer le serveur local. Vérifiez que le Wi-Fi est actif et que le port est libre.')
    } finally {
      setBusy(false)
    }
  }

  async function stop() {
    setBusy(true)
    try {
      await hub.stop()
      setRunning(null)
      setChosen(null)
      onStopped()
    } finally {
      setBusy(false)
    }
  }

  // L'adresse choisie doit faire partie des adresses proposées, sinon on retombe sur la meilleure
  const address = running ? (chosen && running.addresses?.includes(chosen) ? chosen : running.host) : ''
  const link = running
    ? encodePairing({ host: address, port: running.port, token: running.token, sessionId: running.sessionId })
    : ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // presse-papiers refusé : le lien reste affiché et sélectionnable
    }
  }

  if (!running) {
    return (
      <div className="flex flex-col gap-3">
        <p className={cn(typography.small, 'text-foreground/70')}>
          Les autres appareils scannent un code pour échanger avec vous sans Internet, tant qu&apos;ils sont sur le même réseau.
        </p>
        <button type="button" disabled={busy} onClick={() => void start()} className={cn(button.primary, 'self-start')}>
          {busy ? 'Démarrage…' : 'Ouvrir la séance locale'}
        </button>
        {error && (
          <p role="alert" className={cn(typography.small, 'text-destructive')}>
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {running.addresses && running.addresses.length > 1 && (
        <div className="flex flex-col gap-2">
          <label htmlFor="lan-address" className={cn(typography.small, 'font-medium')}>
            Adresse de cet appareil
          </label>
          <select
            id="lan-address"
            value={address}
            onChange={(e) => setChosen(e.target.value)}
            className={cn(typography.small, chat.field, 'self-start')}
          >
            {running.addresses.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <p className={cn(typography.xsmall, 'text-foreground/60')}>
            Choisissez celle du réseau où se trouvent les autres appareils. Le code change avec elle.
          </p>
        </div>
      )}

      {/* Fond blanc imposé : un lecteur de QR exige un fort contraste clair, même en thème sombre */}
      <div className="self-start rounded-[var(--radius)] bg-white p-3">
        <QRCodeSVG value={link} size={224} level="M" title="Code d'accès à la séance locale" />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="lan-share-link" className={cn(typography.small, 'font-medium')}>
          Lien de la séance
        </label>
        <div className="flex gap-2">
          <input
            id="lan-share-link"
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className={cn(typography.small, chat.field)}
          />
          <button type="button" onClick={() => void copy()} className={button.secondary}>
            Copier
          </button>
        </div>
        <p role="status" className={cn(typography.xsmall, 'text-foreground/60')}>
          {copied ? 'Lien copié' : 'Toute personne qui voit ce code peut rejoindre la séance.'}
        </p>
        <p className={cn(typography.xsmall, 'text-foreground/60')}>
          Si personne ne parvient à rejoindre la séance, autorisez l&apos;application dans le pare-feu
          Windows (réseau privé).
        </p>
      </div>

      <button type="button" disabled={busy} onClick={() => void stop()} className={cn(button.secondary, 'self-start')}>
        Fermer la séance locale
      </button>
    </div>
  )
}
```

## `apps/web/src/modules/chat/lan/LanPanel.tsx`

```tsx
//apps\web\src\modules\chat\lan\LanPanel.tsx
'use client'

import {
  describeLan,
  describeOmitted,
  HostLan,
  JoinLan,
  plural,
  useDelayedFlag,
  type HubController,
  type HubStartOptions,
} from '@attendancy/ui'
import { button, card, typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { useChatSync } from '@/modules/chat'
import { useSyncCounts } from './useSyncCounts'

interface LanPanelProps {
  // Présent seulement sur l'appareil de l'hôte (couche native disponible). L'identifiant de
  // séance n'est plus une prop : HostLan le crée à l'ouverture et la couche native le garde.
  hub?: HubController
  // Réglages du relais calculés par l'app (profil métier) : transmis tels quels à HostLan
  hostStartOptions?: Omit<HubStartOptions, 'token' | 'sessionId'>
  // Relais ouvert (ou retrouvé au retour sur la page) / fermé : l'app attache et détache le
  // transport local de l'hôte. onHostStarted doit être idempotent.
  onHostStarted?: (info: { host: string; port: number }) => void
  onHostStopped?: () => void
  // Canaux imposés par le profil métier (classe, salle…) : priment sur ceux du provider
  channels?: string[]
}

const chat_dot = 'inline-block size-2.5 shrink-0 rounded-full border-2'

export function LanPanel({ hub, hostStartOptions, onHostStarted, onHostStopped, channels }: LanPanelProps) {
  const sync = useChatSync()
  const counts = useSyncCounts()
  const connecting = sync?.lan.status === 'connecting' && !sync.lan.failure
  const slow = useDelayedFlag(connecting, 10_000)

  if (!sync) {
    return (
      <p role="status" className={cn(typography.small, 'p-6 text-foreground/70')}>
        Chargement…
      </p>
    )
  }

  const { lan } = sync
  const view = describeLan(lan.status, lan.failure)
  const partial = lan.status === 'connected' ? describeOmitted(lan.omitted) : null
  const active = lan.status === 'connected' || connecting

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6">
      <h1 className={typography.h5}>Réseau local</h1>

      <section aria-labelledby="lan-state" className={cn(card.soft, 'flex flex-col gap-3')}>
        <h2 id="lan-state" className={cn(typography.small, 'flex items-center gap-2 font-medium')}>
          {/* Point plein = connecté, creux = non connecté, barré = refusé : jamais la couleur seule */}
          <span
            aria-hidden
            className={cn(
              chat_dot,
              view.tone === 'on' && 'border-primary bg-primary',
              view.tone === 'wait' && 'border-foreground/60 border-dashed',
              view.tone === 'error' && 'border-destructive bg-destructive',
              view.tone === 'off' && 'border-foreground/60',
            )}
          />
          {view.label}
        </h2>

        {view.detail && (
          <p role="alert" className={cn(typography.small, 'text-destructive')}>
            {view.detail}
          </p>
        )}
        {partial && (
          <p role="status" className={cn(typography.small, 'text-foreground/70')}>
            {partial}
          </p>
        )}
        {lan.status === 'connected' && (
          <p className={cn(typography.xsmall, 'text-foreground/60')}>
            Les noms affichés sont déclarés par chaque appareil : ils ne sont pas vérifiés.
          </p>
        )}
        {slow && (
          <p role="status" className={cn(typography.small, 'text-foreground/70')}>
            La connexion tarde. Vérifiez que vous êtes sur le même réseau Wi-Fi que l&apos;hôte.
          </p>
        )}
        {lan.pairing && active && (
          <p className={cn(typography.xsmall, 'text-foreground/60')}>
            Serveur : {lan.pairing.host}:{lan.pairing.port}
          </p>
        )}

        <ul className={cn(typography.small, 'flex flex-col gap-1 text-foreground/80')}>
          <li>
            {counts.pending > 0
              ? `${plural(counts.pending, 'message attend', 'messages attendent')} d'être envoyé au serveur`
              : "Aucun message en attente d'envoi"}
          </li>
          {counts.failed > 0 && (
            <li className="text-destructive">{plural(counts.failed, 'message a échoué', 'messages ont échoué')}</li>
          )}
          {counts.unverified > 0 && (
            <li>
              {plural(counts.unverified, 'message reçu en local', 'messages reçus en local')}, pas encore confirmé par le
              serveur
            </li>
          )}
        </ul>

        {active && (
          <button type="button" onClick={sync.disconnectLan} className={cn(button.secondary, 'self-start')}>
            Se déconnecter
          </button>
        )}
      </section>

      {!active && (
        <section aria-labelledby="lan-join" className="flex flex-col gap-3">
          <h2 id="lan-join" className={typography.h6}>
            Rejoindre une séance
          </h2>
          <JoinLan onJoin={(p) => sync.connectLan(p, { channels })} />
        </section>
      )}

      {hub && (
        <section aria-labelledby="lan-host" className="flex flex-col gap-3">
          <h2 id="lan-host" className={typography.h6}>
            Ouvrir une séance
          </h2>
          <HostLan
            hub={hub}
            startOptions={hostStartOptions}
            onStarted={onHostStarted}
            // Le transport local est détaché d'abord, puis la connexion LAN cliente est coupée
            onStopped={() => {
              onHostStopped?.()
              sync.disconnectLan()
            }}
          />
        </section>
      )}
    </div>
  )
}
```

## `apps/chat/src/native/LocalHostProvider.tsx` (nouveau)

```tsx
//apps\chat\src\native\LocalHostProvider.tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { createLocalHostTransport } from '@attendancy/chat'
import { useChatSync } from '@/modules/chat'
import { tauriHostBridge, tauriHub } from './host'

// Le transport local de l'hôte vit aussi longtemps que le RELAIS, pas que la page /local :
// l'hôte écrit depuis /channels, et ses messages doivent partir en direct vers les appareils.
// Ce fournisseur est monté dans le layout (sous ChatSyncProvider). Il rattache le transport
// quand un relais tourne déjà au démarrage (rechargement de la webview) ; la page /local le
// rattache à l'ouverture d'une séance et le détache à sa fermeture.

type LocalHost = {
  // Idempotent : sans effet si le transport est déjà rattaché
  attach: () => void
  detach: () => void
}

const LocalHostContext = createContext<LocalHost | null>(null)
export const useLocalHost = () => useContext(LocalHostContext)

export function LocalHostProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const sync = useChatSync()
  const engine = sync?.engine
  const detachRef = useRef<(() => void) | null>(null)

  const detach = useCallback(() => {
    detachRef.current?.()
    detachRef.current = null
  }, [])

  const attach = useCallback(() => {
    // Hors Tauri (vite seul), pas de relais : rien à rattacher
    if (!engine || !isTauri() || detachRef.current) return
    detachRef.current = engine.attach(createLocalHostTransport(tauriHostBridge, { hostUserId: userId }))
  }, [engine, userId])

  // Au démarrage : un relais déjà ouvert (rechargement) reçoit son transport sans repasser par
  // /local. Au démontage (déconnexion, autre utilisateur) : détaché. Le moteur ou l'utilisateur
  // qui change recrée ce transport avec la nouvelle identité.
  useEffect(() => {
    if (!engine || !isTauri()) return
    let cancelled = false
    void tauriHub
      .current()
      .then((current) => {
        if (!cancelled && current) attach()
      })
      .catch(() => {})
    return () => {
      cancelled = true
      detach()
    }
  }, [engine, attach, detach])

  const value = useMemo(() => ({ attach, detach }), [attach, detach])
  return <LocalHostContext.Provider value={value}>{children}</LocalHostContext.Provider>
}
```

## `apps/chat/src/routes/_app/route.tsx`

```tsx
// apps/chat/src/routes/_app/route.tsx
import { useMemo } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import WebSocket from "@tauri-apps/plugin-websocket";
import { requireAuth, useAuthUser } from "@attendancy/auth";
import { toPresenceUser } from "@attendancy/user";
import { createTauriWebSocketCtor } from "@attendancy/chat";
import { ChatSyncProvider } from "@/modules/chat";
import { useChannels } from "@/hooks/data/channels/useChannels";
import { LocalHostProvider } from "../../native/LocalHostProvider";

export const Route = createFileRoute("/_app")({
  beforeLoad: requireAuth,
  component: AppLayout,
});

// Dans l'app Tauri, le LAN passe par le plugin natif. Hors Tauri (vite seul, en développement),
// on garde le WebSocket du navigateur.
const webSocketImpl = isTauri() ? createTauriWebSocketCtor(WebSocket) : undefined;

function AppLayout() {
  const user = useAuthUser();
  // Même identité tant que l'utilisateur ne change pas : ChatSyncProvider ne relance rien
  const presenceUser = useMemo(
    () => (user ? toPresenceUser(user) : null),
    [user],
  );
  const { data } = useChannels({ enabled: !!presenceUser });
  const channelIds = useMemo(
    () => data.items.map((c) => c.id),
    [data.items],
  );

  // Local et immédiat : seulement le temps que la session se résolve, jamais le réseau
  if (!presenceUser) return null;

  return (
    <ChatSyncProvider user={presenceUser} channelIds={channelIds} webSocketImpl={webSocketImpl}>
      {/* Le transport local de l'hôte suit la vie du relais, pas celle de la page /local */}
      <LocalHostProvider userId={presenceUser.id}>
        <div className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </div>
      </LocalHostProvider>
    </ChatSyncProvider>
  );
}
```

## `apps/chat/src/routes/_app/local.tsx`

```tsx
//apps\chat\src\routes\_app\local.tsx
import { useMemo } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { isTauri } from '@tauri-apps/api/core'
import { useAuthUser } from '@attendancy/auth'
import { LanPanel } from '@/modules/chat/lan/LanPanel'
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
      <LanPanel
        hub={hub}
        hostStartOptions={hostStartOptions}
        onHostStarted={localHost?.attach}
        onHostStopped={localHost?.detach}
      />
    </div>
  )
}
```

## `apps/chat/src/native/host.ts` : une ligne à remplacer

Dans `tauriHub`, remplace la ligne `current: …` par :

```ts
  // Même type que HubController.current : il porte aussi le jeton et l'identifiant de séance
  current: () => invoke<Awaited<ReturnType<HubController['current']>>>('lan_host_current'),
```

Tu peux alors retirer `HubInfo` de l'import de `@attendancy/ui` seulement s'il n'est plus utilisé ailleurs dans le fichier. Il l'est encore par `start`, donc ne le retire pas.

## À vérifier à la main

- **Retour sur `/local`** : ouvrir la séance, quitter la page, y revenir. Le lien et le QR sont identiques.
- **Rechargement** : recharger l'app avec le relais ouvert. Même lien, et un message écrit depuis `/channels` arrive sur le téléphone sans passer par `/local`.
- **Fermer puis rouvrir** : fermer la séance puis la rouvrir donne un nouveau `sessionId`.
- **Message depuis `/channels`** : ouvrir la séance, aller sur `/channels`, envoyer un message. Il arrive en direct sur le téléphone.