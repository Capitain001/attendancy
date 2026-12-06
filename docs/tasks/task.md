
Brique 1 livrée en fichiers complets. Aucun comportement nouveau : le code Android et bureau est déplacé tel quel, et seule une commande de lecture est ajoutée. Je n'ai lancé aucun build ni test.

À faire de votre côté :
- Créer `src-tauri/src/platform/` avec `mod.rs`, `capabilities.rs` et `keepalive.rs`.
- **Supprimer** l'ancien `src-tauri/src/keepalive.rs`.
- Remplacer `lan.rs` et `lib.rs`.
- Ajouter `apps/chat/src/native/platform-capabilities.ts`.

Je n'ai pas touché `MUTATIONS.md` : le relais Rust n'est pas modifié. Pour vérifier la non-régression, les commandes à lancer sous Windows sont `cargo test -p attendancy-chat`, puis `cargo test -p chat-relay` (inchangé).

```rust
//apps/chat/src-tauri/src/platform/mod.rs
// Couche d'adaptation par appareil : tout ce qui diffère entre bureau, Android et iOS vit ici.
// Le moteur (chat-relay, lan.rs) n'a aucun `cfg(target_os)` : il interroge cette couche.
//   - capabilities : ce que la plateforme sait faire (lu par l'interface, jamais deviné côté TS)
//   - keepalive    : maintien en vie du relais (service de premier plan Android, sans effet ailleurs)
pub mod capabilities;
pub mod keepalive;
```

```rust
//apps/chat/src-tauri/src/platform/capabilities.rs
use serde::Serialize;

/// Plateforme d'exécution. Une valeur explicite (et non un `cfg!` dispersé) pour que les trois
/// descripteurs soient testables depuis n'importe quel poste de développement.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlatformKind {
    Desktop,
    Android,
    Ios,
}

/// Moyens de trouver un salon sur le réseau, du plus automatique au plus manuel.
/// `Beacon` = balise UDP (beacon.rs) ; `Bonjour` = annonce native (iOS, brique à venir) ;
/// `Manual` = lien, QR ou code d'appairage, toujours disponible.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiscoveryStrategy {
    Beacon,
    Bonjour,
    Manual,
}

/// Ce que la plateforme permet. Lu par l'interface au lieu de tester le système : l'interface
/// adapte ses messages et ses boutons à ces capacités, le moteur n'en dépend pas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformCapabilities {
    pub platform: PlatformKind,
    /// Le relais continue de tourner quand l'application n'est plus au premier plan
    pub can_host_in_background: bool,
    /// Un service de maintien en vie existe (`keepalive`) ; sinon ses commandes sont sans effet
    pub has_keep_alive_service: bool,
    /// Le système demande une autorisation « réseau local » avant tout accès au réseau
    pub requires_local_network_permission: bool,
    /// Stratégies de découverte disponibles, la plus automatique d'abord
    pub discovery: Vec<DiscoveryStrategy>,
}

pub fn capabilities_of(platform: PlatformKind) -> PlatformCapabilities {
    match platform {
        PlatformKind::Desktop => PlatformCapabilities {
            platform,
            can_host_in_background: true,
            has_keep_alive_service: false,
            requires_local_network_permission: false,
            discovery: vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual],
        },
        PlatformKind::Android => PlatformCapabilities {
            platform,
            can_host_in_background: true,
            has_keep_alive_service: true,
            requires_local_network_permission: false,
            discovery: vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual],
        },
        // iOS : pas de service de premier plan, autorisation réseau local obligatoire. La balise UDP
        // n'est pas annoncée tant qu'elle n'est pas validée sur appareil (entitlement multicast) ;
        // seul l'appairage manuel est garanti pour l'instant.
        PlatformKind::Ios => PlatformCapabilities {
            platform,
            can_host_in_background: false,
            has_keep_alive_service: false,
            requires_local_network_permission: true,
            discovery: vec![DiscoveryStrategy::Manual],
        },
    }
}

pub fn current_platform() -> PlatformKind {
    if cfg!(target_os = "android") {
        PlatformKind::Android
    } else if cfg!(target_os = "ios") {
        PlatformKind::Ios
    } else {
        PlatformKind::Desktop
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_bureau_et_android_gardent_leur_comportement_actuel() {
        for platform in [PlatformKind::Desktop, PlatformKind::Android] {
            let c = capabilities_of(platform);
            assert!(c.can_host_in_background);
            assert!(!c.requires_local_network_permission);
            assert_eq!(c.discovery, vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual]);
        }
    }

    #[test]
    fn seul_android_a_un_service_de_maintien() {
        assert!(!capabilities_of(PlatformKind::Desktop).has_keep_alive_service);
        assert!(capabilities_of(PlatformKind::Android).has_keep_alive_service);
        assert!(!capabilities_of(PlatformKind::Ios).has_keep_alive_service);
    }

    #[test]
    fn ios_n_heberge_pas_en_arriere_plan_et_exige_l_autorisation_reseau_local() {
        let c = capabilities_of(PlatformKind::Ios);
        assert!(!c.can_host_in_background);
        assert!(c.requires_local_network_permission);
        assert_eq!(c.discovery, vec![DiscoveryStrategy::Manual]);
    }

    #[test]
    fn toute_plateforme_garde_l_appairage_manuel() {
        for platform in [PlatformKind::Desktop, PlatformKind::Android, PlatformKind::Ios] {
            assert!(capabilities_of(platform).discovery.contains(&DiscoveryStrategy::Manual));
        }
    }

    #[test]
    fn les_capacites_s_ecrivent_en_camel_case_avec_des_valeurs_en_minuscules() {
        let v = serde_json::to_value(capabilities_of(PlatformKind::Ios)).unwrap();
        assert_eq!(v["platform"], "ios");
        assert_eq!(v["canHostInBackground"], false);
        assert_eq!(v["hasKeepAliveService"], false);
        assert_eq!(v["requiresLocalNetworkPermission"], true);
        assert_eq!(v["discovery"], serde_json::json!(["manual"]));
        assert!(v.get("can_host_in_background").is_none(), "pas de clé en snake_case");
    }

    #[test]
    fn la_plateforme_courante_est_celle_de_la_compilation() {
        let expected = if cfg!(target_os = "android") {
            PlatformKind::Android
        } else if cfg!(target_os = "ios") {
            PlatformKind::Ios
        } else {
            PlatformKind::Desktop
        };
        assert_eq!(current_platform(), expected);
    }
}
```

```rust
//apps/chat/src-tauri/src/platform/keepalive.rs
use serde::{Deserialize, Serialize};
#[cfg(target_os = "android")]
use std::sync::Mutex;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Wry};

/// État du service de maintien (Android). Les champs absents valent `false`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KeepAliveStatus {
    pub running: bool,
    pub notifications_enabled: bool,
    pub battery_optimized: bool,
}

/// Service de premier plan Android qui garde le relais en vie. Sur bureau : sans effet.
pub struct KeepAlive {
    #[cfg(target_os = "android")]
    handle: tauri::plugin::PluginHandle<Wry>,
    #[cfg(target_os = "android")]
    last_error: Mutex<Option<String>>,
}

impl KeepAlive {
    #[cfg(target_os = "android")]
    fn call<T: serde::de::DeserializeOwned>(&self, command: &str) -> Result<T, String> {
        self.handle
            .run_mobile_plugin(command, ())
            .map_err(|error| error.to_string())
    }

    /// Meilleur effort : un échec n'empêche pas d'héberger, l'état le dit (`running`).
    pub fn start(&self) -> Result<Option<KeepAliveStatus>, String> {
        #[cfg(target_os = "android")]
        {
            match self.call("startHosting") {
                Ok(status) => {
                    *self.last_error.lock().unwrap() = None;
                    Ok(Some(status))
                }
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    Err(error)
                }
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(None)
        }
    }

    pub fn stop(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            match self.call::<KeepAliveStatus>("stopHosting") {
                Ok(_) => {
                    *self.last_error.lock().unwrap() = None;
                    Ok(())
                }
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    Err(error)
                }
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(())
        }
    }

    /// None hors Android
    pub fn status(&self) -> Result<Option<KeepAliveStatus>, String> {
        #[cfg(target_os = "android")]
        {
            let status = match self.call::<KeepAliveStatus>("status") {
                Ok(status) => status,
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    return Err(error);
                }
            };
            if status.running {
                *self.last_error.lock().unwrap() = None;
                Ok(Some(status))
            } else if let Some(error) = self.last_error.lock().unwrap().clone() {
                Err(error)
            } else {
                Ok(Some(status))
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(None)
        }
    }

    pub fn open_battery_settings(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            self.call::<serde::de::IgnoredAny>("openBatterySettings")
                .map(|_| ())
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(())
        }
    }
}

pub fn init() -> TauriPlugin<Wry> {
    Builder::<Wry>::new("lan-keepalive")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let keepalive = KeepAlive {
                handle: api.register_android_plugin("io.attendancy.chat", "LanServicePlugin")?,
                last_error: Mutex::new(None),
            };
            #[cfg(not(target_os = "android"))]
            let keepalive = {
                let _ = &api;
                KeepAlive {}
            };
            app.manage(keepalive);
            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_etat_lit_les_cles_en_camel_case_et_tolere_les_champs_absents() {
        let s: KeepAliveStatus = serde_json::from_str(
            r#"{"running":true,"notificationsEnabled":false,"batteryOptimized":true}"#,
        )
        .unwrap();
        assert!(s.running && !s.notifications_enabled && s.battery_optimized);

        let vide: KeepAliveStatus = serde_json::from_str("{}").unwrap();
        assert!(!vide.running && !vide.notifications_enabled && !vide.battery_optimized);
    }

    #[test]
    fn l_etat_s_ecrit_en_camel_case() {
        let v = serde_json::to_value(KeepAliveStatus::default()).unwrap();
        assert!(v.get("notificationsEnabled").is_some());
        assert!(v.get("notifications_enabled").is_none());
    }
}
```

```rust
//apps/chat/src-tauri/src/lib.rs
mod lan;
mod platform;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        // Service de premier plan Android qui garde le relais en vie (sans effet sur bureau)
        .plugin(platform::keepalive::init())
        .manage(lan::LanState::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_host_start,
            lan::lan_host_stop,
            lan::lan_host_current,
            lan::lan_host_post,
            lan::lan_host_post_relayed,
            lan::lan_host_snapshot,
            lan::lan_host_peers,
            lan::lan_discover_start,
            lan::lan_discover_stop,
            lan::lan_keepalive_status,
            lan::lan_open_battery_settings,
            lan::lan_platform_capabilities,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

```rust
//apps/chat/src-tauri/src/lan.rs
use std::collections::HashMap;
use std::sync::Mutex;

use crate::platform::capabilities::{capabilities_of, current_platform, PlatformCapabilities};
use crate::platform::keepalive::{KeepAlive, KeepAliveStatus};
use chat_relay::{
    beacon_targets, bind_listener, is_pairable, pick_addresses, run_announcer, run_listener, Beacon,
    Envelope, HostError, HostOptions, HostService, Iface, NetIface, ANNOUNCE_INTERVAL, BEACON_PORT, ROOM_TTL,
};
use serde::{Deserialize, Serialize, Serializer};
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::broadcast::{self, error::RecvError};

// Noms d'événements : identiques côté interface (src/native/host.ts et discovery.ts)
const EVENT_MESSAGE: &str = "lan-host-message";
const EVENT_RESYNC: &str = "lan-host-resync";
const EVENT_ROOMS: &str = "lan-rooms";

/// Session en cours : le jeton et l'identifiant de séance (pour `lan_host_current`, afin que le
/// lien et le QR restent identiques tant que le relais reste ouvert), la tâche qui relaie les
/// messages du réseau vers l'interface, et celle qui annonce le salon sur le réseau (balise UDP).
struct Session {
    token: String,
    session_id: String,
    pump: JoinHandle<()>,
    beacon: Option<JoinHandle<()>>,
}

impl Session {
    fn stop_tasks(&self) {
        self.pump.abort();
        if let Some(beacon) = &self.beacon {
            beacon.abort();
        }
    }
}

/// État géré par Tauri : le service d'hébergement (un seul relais à la fois), sa session, et
/// l'écoute des salons annoncés par les autres appareils (côté invité, une seule à la fois).
#[derive(Default)]
pub struct LanState {
    service: HostService,
    session: Mutex<Option<Session>>,
    discover: Mutex<Option<JoinHandle<()>>>,
}

/// Erreur transmise à l'interface sous la forme `{ code, message }`.
#[derive(Debug)]
pub enum LanError {
    Host(HostError),
    /// Aucune adresse joignable par les autres appareils : le code d'appairage serait inutilisable
    NoAddress,
    /// Écoute des salons impossible (port UDP déjà pris, réseau indisponible...)
    Discover(String),
    KeepAlive(String),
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
            Self::Discover(_) => "DiscoverUnavailable",
            Self::KeepAlive(_) => "KeepAliveUnavailable",
        }
    }

    fn message(&self) -> String {
        match self {
            Self::Host(e) => e.to_string(),
            Self::NoAddress => {
                "Aucune adresse réseau locale : connectez l'appareil à un réseau Wi-Fi ou activez le partage de connexion."
                    .into()
            }
            Self::Discover(e) => format!("L'écoute des salons du réseau est indisponible : {e}"),
            Self::KeepAlive(e) => format!("Le service de maintien Android est indisponible : {e}"),
        }
    }
}

impl From<String> for LanError {
    fn from(e: String) -> Self {
        Self::KeepAlive(e)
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

/// Annonce du salon sur le réseau : le nom affiché et l'identifiant du salon. Absente = aucune
/// balise (séance ouverte depuis /local : on y passe par le QR, pas par la découverte).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnnounceArgs {
    name: String,
    room: String,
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
    announce: Option<AnnounceArgs>,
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

/// Interfaces IPv4 de l'appareil, relues à chaque appel : le réseau peut changer entre deux
/// (Wi-Fi perdu, partage de connexion activé).
fn local_ifaces() -> Vec<NetIface> {
    if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|i| match i.addr {
            if_addrs::IfAddr::V4(v4) => Some(NetIface {
                name: i.name,
                ip: v4.ip,
                netmask: v4.netmask,
            }),
            if_addrs::IfAddr::V6(_) => None,
        })
        .collect()
}

/// Adresses à publier (lien, QR, saisie manuelle), la meilleure d'abord
fn local_addresses() -> Vec<String> {
    let ifaces: Vec<Iface> = local_ifaces()
        .into_iter()
        .map(|i| Iface {
            name: i.name,
            ip: i.ip,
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
    keepalive: State<'_, KeepAlive>,
    mut options: StartArgs,
) -> Result<StartInfo, LanError> {
    // Vérifié AVANT d'ouvrir le port : sans adresse joignable, rien à publier
    let addresses = local_addresses();
    let Some(host) = addresses.first().cloned() else {
        return Err(LanError::NoAddress);
    };

    let token = options.token.clone();
    let session_id = options.session_id.clone();
    let announce = options.announce.take();
    let _ = keepalive.start();
    let running = match state.service.start(options.into()).await {
        Ok(running) => running,
        Err(error) => {
            let _ = keepalive.stop();
            return Err(error.into());
        }
    };

    // S'abonne tout de suite : un `stop` concurrent rendrait NotRunning ici, et l'erreur remonte
    let rx = state.service.subscribe()?;
    let pump = tauri::async_runtime::spawn(pump_events(app, rx));

    // Balise UDP : les invités trouvent le salon sans lien ni QR. Les réseaux sont relus à chaque
    // envoi (partage de connexion activé en cours de séance). Fermée avec le relais.
    let beacon = announce.map(|a| {
        let beacon = Beacon::new(a.room, a.name, running.port);
        tauri::async_runtime::spawn(run_announcer(
            || beacon_targets(&local_ifaces(), BEACON_PORT),
            beacon,
            ANNOUNCE_INTERVAL,
        ))
    });

    let old = state.session.lock().unwrap().replace(Session {
        token,
        session_id,
        pump,
        beacon,
    });
    if let Some(old) = old {
        old.stop_tasks();
    }

    Ok(StartInfo {
        host,
        port: running.port,
        addresses,
    })
}

/// Idempotent, comme `HostService::stop`.
#[tauri::command]
pub async fn lan_host_stop(
    state: State<'_, LanState>,
    keepalive: State<'_, KeepAlive>,
) -> Result<(), LanError> {
    state.service.stop().await;
    if let Some(session) = state.session.lock().unwrap().take() {
        session.stop_tasks();
    }
    keepalive.stop()?;
    Ok(())
}

/// État du service de maintien (Android) ; null sur bureau.
#[tauri::command]
pub fn lan_keepalive_status(
    keepalive: State<'_, KeepAlive>,
) -> Result<Option<KeepAliveStatus>, LanError> {
    keepalive.status().map_err(Into::into)
}

/// Ouvre la liste des applications exemptées de l'optimisation de batterie (Android).
#[tauri::command]
pub fn lan_open_battery_settings(keepalive: State<'_, KeepAlive>) -> Result<(), LanError> {
    keepalive.open_battery_settings().map_err(Into::into)
}

/// Ce que la plateforme courante permet (hébergement en arrière-plan, découverte, autorisation
/// réseau local). Constant pour toute la vie du processus : l'interface peut la lire une fois.
#[tauri::command]
pub fn lan_platform_capabilities() -> PlatformCapabilities {
    capabilities_of(current_platform())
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

/// Message d'un AUTRE auteur que le pont fait descendre du serveur central : inséré dans le salon
/// et rediffusé aux appareils du canal, sans repasser par l'événement `lan-host-message` (il
/// n'est pas remonté au serveur). Ok(true) = nouveau message, Ok(false) = déjà connu. Refus :
/// `{ code }` = raison du relais (`not_member`, `bad_author`, `bad_content`...) ou `NotRunning`.
#[tauri::command]
pub fn lan_host_post_relayed(state: State<'_, LanState>, env: Envelope) -> Result<bool, LanError> {
    Ok(state.service.post_relayed(env)?)
}

#[tauri::command]
pub fn lan_host_snapshot(state: State<'_, LanState>) -> Result<Vec<Envelope>, LanError> {
    Ok(state.service.snapshot()?)
}

/// Appareils connectés au relais (l'hôte lui-même n'est pas un client). Lecture ponctuelle :
/// le relais ne diffuse pas ce nombre.
#[tauri::command]
pub fn lan_host_peers(state: State<'_, LanState>) -> Result<usize, LanError> {
    Ok(state.service.peer_count()?)
}

/// Écoute les salons annoncés sur le réseau : à chaque changement de la liste, l'événement
/// `lan-rooms` porte la liste complète. Idempotent. Seules les adresses locales sont acceptées
/// (même ensemble que le lien d'appairage).
#[tauri::command]
pub async fn lan_discover_start(app: AppHandle, state: State<'_, LanState>) -> Result<(), LanError> {
    if state.discover.lock().unwrap().is_some() {
        return Ok(());
    }
    let socket = match bind_listener(BEACON_PORT).await {
        Ok(socket) => socket,
        // Un appel concurrent a démarré l'écoute entre-temps : elle tient déjà le port
        Err(_) if state.discover.lock().unwrap().is_some() => return Ok(()),
        Err(e) => return Err(LanError::Discover(e.to_string())),
    };
    let task = tauri::async_runtime::spawn(run_listener(socket, is_pairable, ROOM_TTL, move |rooms| {
        let _ = app.emit(EVENT_ROOMS, rooms);
    }));
    if let Some(old) = state.discover.lock().unwrap().replace(task) {
        old.abort();
    }
    Ok(())
}

/// Idempotent. Abandonner la tâche rend le port UDP.
#[tauri::command]
pub fn lan_discover_stop(state: State<'_, LanState>) {
    if let Some(task) = state.discover.lock().unwrap().take() {
        task.abort();
    }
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

        let v = serde_json::to_value(LanError::Discover("port pris".into())).unwrap();
        assert_eq!(v["code"], "DiscoverUnavailable");
        assert!(v["message"].as_str().unwrap().contains("port pris"));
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
        assert!(a.announce.is_none(), "sans annonce : aucune balise");
    }

    #[test]
    fn start_args_lit_l_annonce() {
        let a: StartArgs = serde_json::from_str(
            r#"{"token":"t","sessionId":"s","announce":{"name":"Prof","room":"salon-1"}}"#,
        )
        .unwrap();
        let announce = a.announce.unwrap();
        assert_eq!((announce.name.as_str(), announce.room.as_str()), ("Prof", "salon-1"));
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

    #[test]
    fn la_commande_de_capacites_rend_celles_de_la_plateforme_courante() {
        assert_eq!(lan_platform_capabilities(), capabilities_of(current_platform()));
    }
}
```

```ts
//apps/chat/src/native/platform-capabilities.ts
import { invoke } from '@tauri-apps/api/core'

// Ce que la plateforme courante permet, décrit par la couche d'adaptation Rust
// (src-tauri/src/platform/capabilities.rs). L'interface lit ces capacités au lieu de tester le
// système : les différences entre bureau, Android et iOS restent dans les couches d'adaptation.
// Les noms et valeurs sont identiques côté Rust (camelCase, valeurs en minuscules).

export type PlatformKind = 'desktop' | 'android' | 'ios'

// Du plus automatique au plus manuel : `manual` (lien, QR, code) est toujours disponible
export type DiscoveryStrategy = 'beacon' | 'bonjour' | 'manual'

export type PlatformCapabilities = {
  platform: PlatformKind
  // Le relais continue de tourner quand l'application n'est plus au premier plan
  canHostInBackground: boolean
  // Un service de maintien en vie existe ; sinon `tauriKeepAliveStatus` rend null
  hasKeepAliveService: boolean
  // Le système demande une autorisation « réseau local » avant tout accès au réseau
  requiresLocalNetworkPermission: boolean
  // Stratégies de découverte disponibles, la plus automatique d'abord
  discovery: DiscoveryStrategy[]
}

// Constante pour la vie du processus : à lire une fois
export const tauriPlatformCapabilities = () => invoke<PlatformCapabilities>('lan_platform_capabilities')
```

Prochaine étape, la brique 2 (socle iOS : `tauri ios init`, Info.plist, entitlements, `cfg(target_os = "ios")`). Elle demande un Mac avec Xcode de votre côté. Dites-moi quand la brique 1 passe chez vous et je l'enchaîne.