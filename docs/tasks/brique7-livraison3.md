Livraison 3 ci-dessous
J'ai vérifié trois points :
- **`if-addrs`** : la 0.13.4 expose `Interface { name, addr }` et `IfAddr::V4 { ip }`, et elle supporte Android. Sans sa feature `link-local`, les adresses `169.254.x.x` sont filtrées : je l'active, sinon le repli link-local de `pick_addresses` ne servirait jamais.
- **`tauri-plugin-websocket`** : la 2.5.0 est la dernière stable.
- **`isTauri`** : il existe bien dans `@tauri-apps/api/core`, donc le patch de `route.tsx` tient.

## `apps/chat/src-tauri/Cargo.toml`

```toml
//apps\chat\src-tauri\Cargo.toml
[package]
name = "attendancy-chat"
version.workspace = true
description = "Attendancy Chat app"
authors = []
edition.workspace = true

[lib]
name = "attendancy_chat_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { workspace = true }

[dependencies]
tauri = { workspace = true }
# WebSocket natif : le client LAN des appareils (ws:// vers l'hôte), sans passer par le navigateur
tauri-plugin-websocket = "2"
# Le relais et le service d'hébergement (HostService, pick_addresses)
chat-relay = { path = "../../../crates/chat/relay" }
# Liste des interfaces réseau ; `link-local` : sans elle, les 169.254.x.x sont filtrées et le
# repli de pick_addresses (réseau sans DHCP) ne servirait jamais
if-addrs = { version = "0.13", features = ["link-local"] }
serde = { version = "1", features = ["derive"] }
# Seulement `broadcast::error::RecvError`, pour distinguer « en retard » de « fermé »
tokio = { version = "1", features = ["sync"] }

[dev-dependencies]
serde_json = "1"
```

La première ligne `//apps\chat…` est un repère de chemin comme dans tes autres fichiers : retire-la si ton éditeur de TOML s'en plaint (le TOML veut `#`).

## `apps/chat/src-tauri/src/lan.rs` (nouveau)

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

/// Session en cours : le jeton (pour `lan_host_current`) et la tâche qui relaie les messages
/// du réseau vers l'interface.
struct Session {
    token: String,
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
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartArgs {
    token: String,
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
pub struct StartInfo {
    host: String,
    port: u16,
    addresses: Vec<String>,
}

#[derive(Serialize)]
pub struct CurrentInfo {
    host: String,
    port: u16,
    token: String,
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
    let running = state.service.start(options.into()).await?;

    // S'abonne tout de suite : un `stop` concurrent rendrait NotRunning ici, et l'erreur remonte
    let rx = state.service.subscribe()?;
    let pump = tauri::async_runtime::spawn(pump_events(app, rx));

    let old = state
        .session
        .lock()
        .unwrap()
        .replace(Session { token, pump });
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

/// Relais déjà ouvert (retour sur la page) : on retrouve son code au lieu d'en relancer un.
#[tauri::command]
pub fn lan_host_current(state: State<'_, LanState>) -> Option<CurrentInfo> {
    let running = state.service.current()?;
    let token = state.session.lock().unwrap().as_ref()?.token.clone();
    let addresses = local_addresses();
    let host = addresses
        .first()
        .cloned()
        .unwrap_or_else(|| running.host.clone());
    Some(CurrentInfo {
        host,
        port: running.port,
        token,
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
}
```

## `apps/chat/src-tauri/src/lib.rs`

```rust
//apps\chat\src-tauri\src\lib.rs
mod lan;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        .manage(lan::LanState::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_host_start,
            lan::lan_host_stop,
            lan::lan_host_current,
            lan::lan_host_post,
            lan::lan_host_snapshot,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

## `apps/chat/src-tauri/capabilities/default.json`

```json
{
  "$schema": "https://schema.tauri.app/config/2/capability.json",
  "identifier": "default",
  "description": "Permissions par défaut de Attendancy Chat",
  "windows": ["main"],
  "permissions": ["core:default", "websocket:default"]
}
```

Les commandes `lan_host_*` n'ont pas besoin de permission : ce sont des commandes de l'app, autorisées tant que `build.rs` ne déclare pas de manifeste. Les événements passent par `core:default`.

## `apps/chat/src/native/host.ts` (nouveau)

```ts
//apps\chat\src\native\host.ts
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type { Envelope, HostBridge } from '@attendancy/chat'
import type { HubController, HubInfo } from '@attendancy/ui'

// Couche native de l'hôte : le relais (commandes lan_host_*) vu par l'interface sous la forme
// de HubController (HostLan) et de HostBridge (transport local de l'hôte).
// Noms d'événements : identiques côté Rust (src-tauri/src/lan.rs).
const EVENT_MESSAGE = 'lan-host-message'
const EVENT_RESYNC = 'lan-host-resync'

export const tauriHub: HubController = {
  start: (options) => invoke<HubInfo>('lan_host_start', { options }),
  stop: () => invoke<void>('lan_host_stop'),
  current: () => invoke<(HubInfo & { token: string }) | null>('lan_host_current'),
}

// `listen` est asynchrone : l'abonnement n'est effectif qu'une fois sa promesse résolue.
// Or le transport local s'abonne PUIS lit l'instantané, et la garantie « rien ne se perd entre
// les deux » ne tient que si l'abonnement est réellement posé avant la lecture. snapshot() attend
// donc les abonnements en cours.
const registrations = new Set<Promise<UnlistenFn>>()

function subscribe<T>(event: string, cb: (payload: T) => void): () => void {
  const registration = listen<T>(event, (e) => cb(e.payload))
  registrations.add(registration)
  const settled = () => void registrations.delete(registration)
  registration.then(settled, settled)
  // Se désabonner avant la fin de l'abonnement est permis : on le retire dès qu'il est posé
  return () => void registration.then((off) => off()).catch(() => {})
}

// Refus du relais : l'erreur transmise est { code, message } (voir LanError côté Rust), que
// le transport local lit pour distinguer un refus de message d'une panne du relais.
export const tauriHostBridge: HostBridge = {
  post: (env) => invoke<boolean>('lan_host_post', { env }),
  onMessage: (cb) => subscribe<Envelope>(EVENT_MESSAGE, cb),
  onResync: (cb) => subscribe<null>(EVENT_RESYNC, () => cb()),
  snapshot: async () => {
    await Promise.allSettled([...registrations])
    return invoke<Envelope[]>('lan_host_snapshot')
  },
}
```

`@tauri-apps/plugin-websocket` doit déjà être dans le `package.json` d'`apps/chat` depuis ton installation. Rien d'autre à changer côté JS.

## Essai Android avec l'hôte Windows

1. `bun run tauri android init` dans `apps/chat` (Android Studio, NDK, `JAVA_HOME`, `ANDROID_HOME` et les cibles Rust Android doivent être installés).
2. Lance l'hôte sur Windows (`bun run tauri:dev` ou le build NSIS), puis ouvre la séance locale. Au premier démarrage, autorise le pare-feu Windows en réseau privé.
3. Construis l'APK en debug (`bun run tauri android build --debug`), car une build release doit être signée pour s'installer. Le `tauri android dev` n'est pas adapté ici : le téléphone ne joint pas `localhost:1420`.
4. Scanne le QR depuis le téléphone, sur le même Wi-Fi.
5. Seule une build release signée dit si le `ws://` du navigateur est bloqué en release : le debug autorise le trafic en clair. C'est cette question qui justifie l'adaptateur, mais le plugin fonctionne dans les deux cas.

Un hôte Android n'est pas couvert : sans service de premier plan, le relais s'arrêterait en arrière-plan. C'est hors périmètre, comme convenu.

## Ce que je n'ai pas pu vérifier

- Le chemin `../../../crates/chat/relay` suppose que `apps/chat/src-tauri` est à trois niveaux de la racine du workspace. Ajuste-le sinon.
- Les trois noms exportés par `chat-relay` (`HostService`, `pick_addresses`, `Iface`) viennent de la livraison 2 : relis que son `lib.rs` a bien reçu les réexportations, et corrige la ligne `Rejected(reason) => *reason`.
- `isTauri` sort bien du `.d.ts` de `@tauri-apps/api`, mais la classe `WebSocket` du plugin passée à `createTauriWebSocketCtor` reste à confirmer au `tsc`.

## Essais à la main

Ces essais couvrent la colle, qui n'a pas de test automatisé :
- **Démarrage** : ouvrir la séance affiche un QR, et la liste d'adresses apparaît si l'appareil en a plusieurs.
- **Retour sur la page** : quitter la page `/local` puis y revenir retrouve le même QR, et le transport local se rattache.
- **Échange** : un message d'un téléphone arrive chez l'hôte, et inversement.
- **Fermeture** : « Fermer la séance locale » libère le port (un second démarrage réussit).
- **Sans réseau** : couper le Wi-Fi puis ouvrir la séance affiche l'erreur de démarrage, sans port laissé ouvert.