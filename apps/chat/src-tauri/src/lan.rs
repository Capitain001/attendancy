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
