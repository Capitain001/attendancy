L'étape 2 est livrée en un seul envoi : 7 fichiers complets, dont 1 nouveau (`tests/relayed.rs`). Je n'ai lancé aucun build ni test.

Écarts avec le plan :
- **TypeScript** : `HostBridge` reste inchangé, car ses faux de tests deviendraient invalides si on y ajoutait une méthode obligatoire. `postRelayed` est exposé par un type séparé, `HostRelayedBridge`, dans `apps/chat/src/native/host.ts`.
- **Tauri** : aucune permission à déclarer. `build.rs` n'a pas de manifeste d'application, donc les commandes de l'app sont autorisées par défaut.

```rust
//crates\chat\relay\src\hub.rs
use std::collections::{HashMap, HashSet, VecDeque};
use std::fmt;
use std::io;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::{Sink, SinkExt, StreamExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc::error::TrySendError;
use tokio::sync::{broadcast, mpsc, watch, Notify};
use tokio::task::{JoinHandle, JoinSet};
use tokio::time::{timeout_at, Instant};
use tokio_tungstenite::accept_async_with_config;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::{CloseFrame, WebSocketConfig};
use tokio_tungstenite::tungstenite::Message;

use crate::backlog::select_backlog;
use crate::protocol::{ClientFrame, Envelope, ServerFrame};
use crate::rate::Bucket;

/// Longueur maximale d'un identifiant (message, canal, utilisateur) : des UUID en pratique.
const MAX_ID_LEN: usize = 64;

#[derive(Clone)]
pub struct HubConfig {
    /// Jeton de séance, affiché dans le QR code de l'enseignant.
    pub token: String,
    /// canal -> utilisateurs autorisés. `None` = tout porteur du jeton est accepté.
    /// ATTENTION : filtre une identité DÉCLARÉE dans le `hello`, pas un contrôle d'accès.
    pub members: Option<HashMap<String, HashSet<String>>>,
    /// Identité de l'utilisateur qui héberge le relais (même processus). Aucun client réseau ne
    /// peut la porter (`author_reserved`) : ses messages passent par `HubHandle::post_as_host`.
    pub host_user_id: Option<String>,
    pub max_backlog: usize,
    pub max_content_len: usize,
    /// Taille maximale d'un message WebSocket, en octets. Doit rester supérieure à
    /// `6 * max_content_len + 1024` (pire cas : caractères de contrôle échappés en JSON).
    /// L'envoi de fichiers changera cette valeur, pas le code.
    pub max_message_bytes: usize,
    /// Taille maximale du `welcome` (backlog sérialisé), en octets. Au-delà, les messages les
    /// plus anciens sont omis (`omitted`) et rattrapés à la reconnexion via `known`.
    /// Doit rester supérieure à un message pire cas (`6 * max_content_len + 1024`).
    pub max_welcome_bytes: usize,
    /// Bornes du `hello` : un client légitime déclare quelques canaux et ~200 ids connus.
    pub max_hello_channels: usize,
    pub max_known: usize,
    /// Nombre de canaux distincts gardés en mémoire (sans `members`, un porteur du jeton peut
    /// sinon en créer à volonté).
    pub max_channels: usize,
    pub max_connections: usize,
    /// Connexions qui n'ont pas encore envoyé leur `hello` : chacune retient une tâche.
    pub max_pending_hello: usize,
    /// Délai pour terminer la poignée de main WebSocket ET envoyer le `hello`.
    pub hello_timeout: Duration,
    /// Débit par client : `rate_burst` messages d'un coup, puis `rate_per_sec` par seconde.
    /// Large : un usage normal (frappe, renvoi d'une file) ne doit jamais l'atteindre.
    pub rate_burst: u32,
    pub rate_per_sec: f64,
    /// Refus consécutifs au-delà desquels la connexion est coupée (inondation, pas rafale).
    pub max_strikes: u32,
    /// Temps laissé aux connexions pour se fermer à l'arrêt, avant de les abandonner.
    pub stop_grace: Duration,
    /// Inactivité tolérée après le `hello` : aucune trame REÇUE (texte, binaire, ping, pong)
    /// pendant ce délai et la connexion est fermée (Close 1008 `idle_timeout`). Les trames
    /// envoyées par le relais ne comptent pas. Un client rattrape par `known` à la reconnexion.
    /// Un onglet de navigateur en arrière-plan peut espacer ses minuteurs à ~1 min : un client
    /// coupé à tort se reconnecte sans perte.
    pub idle_timeout: Duration,
    /// Plafond de chaque écriture vers un client (message, Close, fermeture). Au-delà, la tâche
    /// s'arrête et la socket est abandonnée : un client qui ne lit plus ne retient rien.
    pub write_timeout: Duration,
    /// Messages en attente d'envoi par client. File pleine = client lent : il est retiré
    /// tout de suite (mémoire bornée) puis reçoit un Close 1013 `slow_consumer`, au mieux
    /// (si sa socket n'accepte plus d'écriture, `write_timeout` le coupe sans Close).
    pub out_queue_capacity: usize,
}

impl HubConfig {
    pub fn new(token: impl Into<String>) -> Self {
        Self {
            token: token.into(),
            members: None,
            host_user_id: None,
            max_backlog: 500,
            max_content_len: 4000,
            max_message_bytes: 64 * 1024,
            max_welcome_bytes: 256 * 1024,
            max_hello_channels: 64,
            max_known: 1000,
            max_channels: 64,
            max_connections: 256,
            max_pending_hello: 32,
            hello_timeout: Duration::from_secs(5),
            rate_burst: 100,
            rate_per_sec: 50.0,
            max_strikes: 20,
            stop_grace: Duration::from_secs(2),
            idle_timeout: Duration::from_secs(60),
            write_timeout: Duration::from_secs(10),
            out_queue_capacity: 256,
        }
    }
}

/// Échec de l'ouverture du relais, avec de quoi afficher un message à l'enseignant.
#[derive(Debug)]
pub enum StartError {
    PortInUse { bind: String },
    PermissionDenied { bind: String },
    AddressNotAvailable { bind: String },
    Io(io::Error),
}

impl StartError {
    /// Code stable lisible par machine ; le texte de `Display` est pour l'humain.
    pub fn code(&self) -> &'static str {
        match self {
            Self::PortInUse { .. } => "port_in_use",
            Self::PermissionDenied { .. } => "permission_denied",
            Self::AddressNotAvailable { .. } => "address_unavailable",
            Self::Io(_) => "start_failed",
        }
    }

    fn from_bind(bind: &str, e: io::Error) -> Self {
        let bind = bind.to_string();
        match e.kind() {
            io::ErrorKind::AddrInUse => Self::PortInUse { bind },
            io::ErrorKind::PermissionDenied => Self::PermissionDenied { bind },
            io::ErrorKind::AddrNotAvailable => Self::AddressNotAvailable { bind },
            _ => Self::Io(e),
        }
    }
}

impl fmt::Display for StartError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::PortInUse { bind } => write!(
                f,
                "Le port de {bind} est déjà utilisé par un autre programme. Fermez-le ou choisissez un autre port."
            ),
            Self::PermissionDenied { bind } => write!(f, "Le système refuse l'ouverture de {bind}."),
            Self::AddressNotAvailable { bind } => {
                write!(f, "L'adresse {bind} n'existe pas sur cet appareil.")
            }
            Self::Io(e) => write!(f, "Impossible d'ouvrir le serveur local : {e}"),
        }
    }
}

impl std::error::Error for StartError {}

struct Client {
    channels: HashSet<String>,
    /// File de sortie BORNÉE : `try_send` sous le verrou, jamais d'attente.
    tx: mpsc::Sender<Message>,
    /// Signal d'éviction : une file pleine ne peut plus recevoir de Close, il faut donc un
    /// canal à part pour réveiller la tâche du client. `notify_one` garde un permis si la
    /// tâche n'attend pas encore : le signal n'est jamais perdu.
    evict: Arc<Notify>,
}

struct Stored {
    /// Rang d'insertion dans le relais (global, croissant) : sert à couper le `welcome`.
    seq: u64,
    env: Envelope,
}

#[derive(Default)]
struct Channel {
    order: VecDeque<String>,
    by_id: HashMap<String, Stored>,
}

struct State {
    next_id: u64,
    next_seq: u64,
    pre_hello: usize,
    clients: HashMap<u64, Client>,
    channels: HashMap<String, Channel>,
    /// Messages acceptés depuis le réseau, pour l'hôte (`HubHandle::subscribe`).
    events: broadcast::Sender<Envelope>,
}

/// Une connexion qui n'a pas encore envoyé son `hello` occupe une place, rendue à coup sûr
/// (refus, délai dépassé, tâche abandonnée) grâce à `Drop`.
struct PreHello {
    state: Arc<Mutex<State>>,
    active: bool,
}

impl PreHello {
    fn new(state: Arc<Mutex<State>>) -> Self {
        Self { state, active: true }
    }

    /// À appeler avec le verrou déjà pris (enregistrement du client, au même instant).
    fn release_in(&mut self, s: &mut State) {
        if self.active {
            s.pre_hello = s.pre_hello.saturating_sub(1);
            self.active = false;
        }
    }
}

impl Drop for PreHello {
    fn drop(&mut self) {
        if self.active {
            if let Ok(mut s) = self.state.lock() {
                s.pre_hello = s.pre_hello.saturating_sub(1);
            }
        }
    }
}

pub struct HubHandle {
    pub addr: SocketAddr,
    state: Arc<Mutex<State>>,
    cfg: Arc<HubConfig>,
    shutdown: watch::Sender<bool>,
    task: Option<JoinHandle<()>>,
}

impl HubHandle {
    /// Tous les messages gardés par le hub (pour inspection ou export).
    pub fn snapshot(&self) -> Vec<Envelope> {
        let state = self.state.lock().unwrap();
        state
            .channels
            .values()
            .flat_map(|c| {
                c.order
                    .iter()
                    .filter_map(|id| c.by_id.get(id).map(|st| st.env.clone()))
            })
            .collect()
    }

    pub fn peer_count(&self) -> usize {
        self.state.lock().unwrap().clients.len()
    }

    /// Messages acceptés depuis le réseau (jamais ceux de l'hôte lui-même, ni ceux que le pont
    /// y insère par `post_relayed` : l'hôte les connaît déjà).
    /// Un récepteur trop lent perd les plus anciens (`RecvError::Lagged`).
    pub fn subscribe(&self) -> broadcast::Receiver<Envelope> {
        self.state.lock().unwrap().events.subscribe()
    }

    /// Entrée des messages de l'hôte, sans passer par une socket.
    /// Ok(true) = nouveau message, Ok(false) = déjà connu. Err = raison du refus
    /// (`no_host`, `author_mismatch`, `not_member`, `bad_*`, `channel_limit`).
    pub fn post_as_host(&self, env: Envelope) -> Result<bool, &'static str> {
        let Some(host) = self.cfg.host_user_id.as_deref() else {
            return Err("no_host");
        };
        check_shape(&env)?;
        if env.author_id != host {
            return Err("author_mismatch");
        }
        if let Some(members) = &self.cfg.members {
            if !members.get(&env.channel_id).map_or(false, |u| u.contains(host)) {
                return Err("not_member");
            }
        }
        check_content(&self.cfg, &env)?;
        store_and_fan_out(&self.state, &self.cfg, &Origin::Host, env)
    }

    /// Entrée des messages d'AUTRES auteurs que le pont fait descendre du serveur central :
    /// l'hôte les insère dans ce salon, aucun client réseau ne peut atteindre cette méthode.
    /// L'identité du pont n'est jamais celle de l'auteur : `author_id` reste celui du message.
    ///
    /// Ce que le relais contrôle, et ce qu'il ne contrôle pas :
    /// - forme, auteur borné (`bad_author`) et contenu, comme pour les autres entrées ;
    /// - le canal doit être connu de ce salon (`not_member`) quand `members` est défini ;
    /// - l'auteur n'est PAS comparé à `members` ni au `hello` : il vient d'un autre réseau.
    ///   Le serveur central a déjà vérifié son appartenance au canal et sa signature, le relais
    ///   ne lit pas `sig` et ne prétend pas l'authentifier.
    ///
    /// Le message est gardé dans l'historique et rediffusé aux clients du canal, mais PAS rendu à
    /// l'hôte par `subscribe` : sinon le pont remonterait au serveur ce qu'il vient de descendre.
    /// Un message déjà connu (même id) n'est pas rediffusé, y compris quand son auteur est
    /// l'hôte (un message de l'hôte revenu du serveur).
    /// Ok(true) = nouveau message, Ok(false) = déjà connu. Err = raison du refus
    /// (`not_member`, `bad_author`, `bad_*`, `channel_limit`).
    pub fn post_relayed(&self, env: Envelope) -> Result<bool, &'static str> {
        check_shape(&env)?;
        check_author(&env)?;
        if let Some(members) = &self.cfg.members {
            if !members.contains_key(&env.channel_id) {
                return Err("not_member");
            }
        }
        check_content(&self.cfg, &env)?;
        store_and_fan_out(&self.state, &self.cfg, &Origin::Bridge, env)
    }

    /// Ferme chaque connexion (trame Close), libère le port et attend la fin des tâches,
    /// dans la limite de `stop_grace`.
    pub async fn stop(mut self) {
        let _ = self.shutdown.send(true);
        if let Some(task) = self.task.take() {
            let _ = task.await;
        }
    }
}

/// Abandonner le handle déclenche l'arrêt, sans l'attendre (`Drop` ne peut pas être asynchrone).
/// Pour attendre la fin, appeler `stop().await`.
impl Drop for HubHandle {
    fn drop(&mut self) {
        let _ = self.shutdown.send(true);
    }
}

pub async fn start(cfg: HubConfig, bind: &str) -> Result<HubHandle, StartError> {
    let listener = TcpListener::bind(bind)
        .await
        .map_err(|e| StartError::from_bind(bind, e))?;
    let addr = listener.local_addr().map_err(StartError::Io)?;

    let (events, _) = broadcast::channel(256);
    let state = Arc::new(Mutex::new(State {
        next_id: 0,
        next_seq: 0,
        pre_hello: 0,
        clients: HashMap::new(),
        channels: HashMap::new(),
        events,
    }));
    let cfg = Arc::new(cfg);
    let (shutdown, shutdown_rx) = watch::channel(false);

    let task = tokio::spawn(accept_loop(listener, cfg.clone(), state.clone(), shutdown_rx));

    Ok(HubHandle {
        addr,
        state,
        cfg,
        shutdown,
        task: Some(task),
    })
}

async fn accept_loop(
    listener: TcpListener,
    cfg: Arc<HubConfig>,
    state: Arc<Mutex<State>>,
    mut shutdown: watch::Receiver<bool>,
) {
    let mut tasks: JoinSet<()> = JoinSet::new();

    while !*shutdown.borrow() {
        tokio::select! {
            _ = shutdown.changed() => break,
            accepted = listener.accept() => {
                let Ok((stream, _)) = accepted else {
                    // Descripteurs épuisés, par exemple : ne pas tourner à vide
                    tokio::time::sleep(Duration::from_millis(50)).await;
                    continue;
                };
                let admitted = {
                    let mut s = state.lock().unwrap();
                    let total = s.clients.len() + s.pre_hello;
                    if s.pre_hello >= cfg.max_pending_hello || total >= cfg.max_connections {
                        false
                    } else {
                        s.pre_hello += 1;
                        true
                    }
                };
                if !admitted {
                    drop(stream);
                    continue;
                }
                tasks.spawn(handle(
                    stream,
                    cfg.clone(),
                    state.clone(),
                    shutdown.clone(),
                    PreHello::new(state.clone()),
                ));
            }
            Some(_) = tasks.join_next(), if !tasks.is_empty() => {}
        }
    }

    // Le port est rendu tout de suite : on peut rouvrir un relais pendant que les clients se ferment
    drop(listener);

    // Chaque connexion voit le signal et envoie sa trame Close ; on leur laisse un délai
    let _ = tokio::time::timeout(cfg.stop_grace, async {
        while tasks.join_next().await.is_some() {}
    })
    .await;
    // Les retardataires (poignée de main bloquée, par exemple) sont abandonnés
    tasks.shutdown().await;
}

fn text(frame: &ServerFrame) -> Message {
    Message::Text(serde_json::to_string(frame).unwrap())
}

fn close_frame(code: CloseCode, reason: &'static str) -> Message {
    Message::Close(Some(CloseFrame {
        code,
        reason: reason.into(),
    }))
}

/// Écriture bornée par `limit` : Err si la socket n'accepte pas la trame à temps, ou si elle
/// est fermée. Sans ce plafond, un client qui ne lit plus (tampons TCP pleins) bloquerait sa
/// tâche indéfiniment, sourde à l'arrêt, aux trames entrantes et à l'éviction.
async fn send_within<S>(sink: &mut S, msg: Message, limit: Duration) -> Result<(), ()>
where
    S: Sink<Message> + Unpin,
{
    match tokio::time::timeout(limit, sink.send(msg)).await {
        Ok(Ok(())) => Ok(()),
        _ => Err(()),
    }
}

/// Envoie une trame Close puis ferme, chaque étape bornée par `limit`. Au mieux : si la socket
/// n'accepte plus d'écriture, rien ne part et la connexion est simplement abandonnée.
async fn close_with<S>(sink: &mut S, code: CloseCode, reason: &'static str, limit: Duration)
where
    S: Sink<Message> + Unpin,
{
    if send_within(sink, close_frame(code, reason), limit).await.is_ok() {
        let _ = tokio::time::timeout(limit, sink.close()).await;
    }
}

fn token_matches(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn ws_config(cfg: &HubConfig) -> WebSocketConfig {
    let mut c = WebSocketConfig::default();
    c.max_message_size = Some(cfg.max_message_bytes);
    c.max_frame_size = Some(cfg.max_message_bytes);
    c
}

async fn refuse<S>(sink: &mut S, reason: &str, limit: Duration)
where
    S: Sink<Message> + Unpin,
{
    if send_within(sink, text(&ServerFrame::reject(None, reason)), limit)
        .await
        .is_ok()
    {
        let _ = tokio::time::timeout(limit, sink.close()).await;
    }
}

fn hello_out_of_bounds(cfg: &HubConfig, user_id: &str, channels: &[String], known: &[String]) -> bool {
    user_id.is_empty()
        || user_id.len() > MAX_ID_LEN
        || channels.len() > cfg.max_hello_channels
        || known.len() > cfg.max_known
        || channels.iter().chain(known.iter()).any(|s| s.len() > MAX_ID_LEN)
}

async fn handle(
    stream: TcpStream,
    cfg: Arc<HubConfig>,
    state: Arc<Mutex<State>>,
    mut shutdown: watch::Receiver<bool>,
    mut pre: PreHello,
) {
    // Un seul délai pour la poignée de main ET le hello : sans lui, une connexion ouverte
    // qui ne dit rien retiendrait une tâche indéfiniment.
    let deadline = Instant::now() + cfg.hello_timeout;

    let Ok(Ok(ws)) = timeout_at(deadline, accept_async_with_config(stream, Some(ws_config(&cfg)))).await
    else {
        return;
    };
    let (mut sink, mut incoming) = ws.split();

    let Ok(Some(Ok(Message::Text(raw)))) = timeout_at(deadline, incoming.next()).await else {
        return;
    };

    let Ok(ClientFrame::Hello {
        token,
        user_id,
        channels,
        known,
        ..
    }) = serde_json::from_str::<ClientFrame>(&raw)
    else {
        refuse(&mut sink, "bad_hello", cfg.write_timeout).await;
        return;
    };

    if !token_matches(&token, &cfg.token) {
        refuse(&mut sink, "bad_token", cfg.write_timeout).await;
        return;
    }
    if hello_out_of_bounds(&cfg, &user_id, &channels, &known) {
        refuse(&mut sink, "bad_hello", cfg.write_timeout).await;
        return;
    }
    if cfg.host_user_id.as_deref() == Some(user_id.as_str()) {
        refuse(&mut sink, "author_reserved", cfg.write_timeout).await;
        return;
    }

    let allowed: HashSet<String> = channels
        .into_iter()
        .filter(|c| match &cfg.members {
            Some(m) => m.get(c).map_or(false, |users| users.contains(&user_id)),
            None => true,
        })
        .collect();

    if allowed.is_empty() {
        refuse(&mut sink, "not_member", cfg.write_timeout).await;
        return;
    }

    // `max(1)` : une capacité nulle ferait paniquer `mpsc::channel`
    let (tx, mut rx) = mpsc::channel::<Message>(cfg.out_queue_capacity.max(1));
    let evict = Arc::new(Notify::new());
    let known: HashSet<String> = known.into_iter().collect();

    let (client_id, backlog, omitted, peers) = {
        let mut s = state.lock().unwrap();
        pre.release_in(&mut s);
        s.next_id += 1;
        let id = s.next_id;

        let (backlog, omitted) = {
            let mut candidates: Vec<(u64, &Envelope)> = Vec::new();
            for ch in &allowed {
                if let Some(c) = s.channels.get(ch) {
                    for mid in &c.order {
                        if known.contains(mid) {
                            continue;
                        }
                        if let Some(st) = c.by_id.get(mid) {
                            candidates.push((st.seq, &st.env));
                        }
                    }
                }
            }
            select_backlog(candidates, cfg.max_welcome_bytes)
        };

        s.clients.insert(
            id,
            Client {
                channels: allowed.clone(),
                tx,
                evict: evict.clone(),
            },
        );
        let peers = s.clients.len();
        (id, backlog, omitted, peers)
    };

    if send_within(
        &mut sink,
        text(&ServerFrame::Welcome {
            backlog,
            peers,
            omitted,
        }),
        cfg.write_timeout,
    )
    .await
    .is_err()
    {
        state.lock().unwrap().clients.remove(&client_id);
        return;
    }

    let mut bucket = Bucket::new(cfg.rate_burst, cfg.rate_per_sec, Instant::now());
    let mut strikes: u32 = 0;

    // Inactivité : poussé à chaque trame reçue. Ne démarre qu'après le `hello`, qui a déjà
    // son propre délai.
    let idle = tokio::time::sleep(cfg.idle_timeout);
    tokio::pin!(idle);

    loop {
        // `biased` : l'ordre ci-dessous est l'ordre de priorité. L'arrêt et l'éviction passent
        // avant la file de sortie (sinon une file pleine masquerait le signal), la file avant
        // les trames entrantes (elle est bornée, donc ne peut pas affamer le reste).
        tokio::select! {
            biased;
            _ = shutdown.changed() => {
                close_with(&mut sink, CloseCode::Away, "relay_stopped", cfg.write_timeout).await;
                break;
            }
            _ = evict.notified() => {
                // Déjà retiré de `clients` par `store_and_fan_out` : la file est abandonnée,
                // le client rattrape par `known` à sa reconnexion.
                close_with(&mut sink, CloseCode::Again, "slow_consumer", cfg.write_timeout).await;
                break;
            }
            _ = &mut idle => {
                close_with(&mut sink, CloseCode::Policy, "idle_timeout", cfg.write_timeout).await;
                break;
            }
            out = rx.recv() => match out {
                Some(out) => {
                    if send_within(&mut sink, out, cfg.write_timeout).await.is_err() {
                        break;
                    }
                }
                None => break,
            },
            frame = incoming.next() => {
                // Toute trame reçue prouve que le client est vivant
                if matches!(frame, Some(Ok(_))) {
                    idle.as_mut().reset(Instant::now() + cfg.idle_timeout);
                }
                match frame {
                    Some(Ok(Message::Text(raw))) => {
                        let limited = bucket.take(Instant::now()).err();
                        let reply = match (serde_json::from_str::<ClientFrame>(&raw), limited) {
                            (Ok(ClientFrame::Msg { env }), Some(ms)) => ServerFrame::Reject {
                                id: Some(env.id),
                                reason: "rate_limited".into(),
                                retry_after_ms: Some(ms),
                            },
                            (_, Some(ms)) => ServerFrame::Reject {
                                id: None,
                                reason: "rate_limited".into(),
                                retry_after_ms: Some(ms),
                            },
                            (Ok(ClientFrame::Msg { env }), None) => {
                                ingest(&state, &cfg, client_id, &user_id, &allowed, env)
                            }
                            (Ok(ClientFrame::Ping), None) => ServerFrame::Pong,
                            (_, None) => ServerFrame::reject(None, "bad_frame"),
                        };

                        let throttled = matches!(
                            &reply,
                            ServerFrame::Reject { reason, .. } if reason.as_str() == "rate_limited"
                        );
                        strikes = if throttled { strikes + 1 } else { 0 };

                        if send_within(&mut sink, text(&reply), cfg.write_timeout).await.is_err() {
                            break;
                        }
                        if strikes > cfg.max_strikes {
                            close_with(&mut sink, CloseCode::Policy, "rate_limited", cfg.write_timeout).await;
                            break;
                        }
                    }
                    Some(Ok(Message::Binary(_))) => {
                        // Aucun usage prévu : on ne répond pas, mais on compte pour que
                        // l'inondation de trames binaires soit coupée comme les autres.
                        if bucket.take(Instant::now()).is_err() {
                            strikes += 1;
                            if strikes > cfg.max_strikes {
                                close_with(&mut sink, CloseCode::Policy, "rate_limited", cfg.write_timeout).await;
                                break;
                            }
                        }
                    }
                    Some(Ok(Message::Ping(p))) => {
                        if send_within(&mut sink, Message::Pong(p), cfg.write_timeout).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }

    // No-op si le client a déjà été évincé par `store_and_fan_out`
    state.lock().unwrap().clients.remove(&client_id);
}

/// D'où vient un message qui entre dans le relais.
enum Origin {
    /// Un client réseau, sous l'identité déclarée à son `hello`.
    Client(u64),
    /// L'hôte, sous son identité (`post_as_host`).
    Host,
    /// Le pont : message d'un AUTRE auteur, descendu du serveur central (`post_relayed`).
    Bridge,
}

fn check_shape(env: &Envelope) -> Result<(), &'static str> {
    if env.v != 1 {
        return Err("bad_version");
    }
    if env.id.is_empty()
        || env.id.len() > MAX_ID_LEN
        || env.parent_id.as_deref().map_or(false, |p| p.len() > MAX_ID_LEN)
    {
        return Err("bad_id");
    }
    if env.channel_id.is_empty() || env.channel_id.len() > MAX_ID_LEN {
        return Err("bad_channel");
    }
    Ok(())
}

/// Auteur d'un message relayé : seule borne possible, puisqu'il ne se compare ni au `hello`
/// ni à l'hôte (les autres entrées le comparent à une identité déjà bornée).
fn check_author(env: &Envelope) -> Result<(), &'static str> {
    if env.author_id.is_empty() || env.author_id.len() > MAX_ID_LEN {
        return Err("bad_author");
    }
    Ok(())
}

fn check_content(cfg: &HubConfig, env: &Envelope) -> Result<(), &'static str> {
    let len = env.content.chars().count();
    if env.content.trim().is_empty() || len > cfg.max_content_len {
        return Err("bad_content");
    }
    Ok(())
}

/// Entrée d'un message venu du réseau. Ordre des contrôles : forme, canal, identité, contenu.
fn ingest(
    state: &Mutex<State>,
    cfg: &HubConfig,
    client_id: u64,
    user_id: &str,
    allowed: &HashSet<String>,
    env: Envelope,
) -> ServerFrame {
    let id = env.id.clone();
    let refuse = |reason: &'static str| ServerFrame::reject(Some(id.clone()), reason);

    if let Err(r) = check_shape(&env) {
        return refuse(r);
    }
    if !allowed.contains(&env.channel_id) {
        return refuse("not_member");
    }
    if cfg.host_user_id.as_deref() == Some(env.author_id.as_str()) {
        return refuse("author_reserved");
    }
    // Compare à l'identité DÉCLARÉE au hello : empêche l'incohérence, pas l'usurpation.
    if env.author_id != user_id {
        return refuse("author_mismatch");
    }
    if let Err(r) = check_content(cfg, &env) {
        return refuse(r);
    }

    match store_and_fan_out(state, cfg, &Origin::Client(client_id), env) {
        Ok(created) => ServerFrame::Ack {
            id: id.clone(),
            dup: !created,
        },
        Err(r) => refuse(r),
    }
}

/// Garde le message et le relaie. Ok(true) = nouveau, Ok(false) = doublon (rien n'est rediffusé).
/// Un client dont la file est pleine est évincé : retiré de `clients` sur-le-champ (mémoire
/// bornée, `peer_count` juste) et prévenu par `evict` pour que sa tâche tente un Close.
fn store_and_fan_out(
    state: &Mutex<State>,
    cfg: &HubConfig,
    origin: &Origin,
    env: Envelope,
) -> Result<bool, &'static str> {
    let mut guard = state.lock().unwrap();
    let s = &mut *guard; // références disjointes sur les champs (canal et compteur)

    if !s.channels.contains_key(&env.channel_id) && s.channels.len() >= cfg.max_channels {
        return Err("channel_limit");
    }
    let channel = s.channels.entry(env.channel_id.clone()).or_default();
    if channel.by_id.contains_key(&env.id) {
        return Ok(false);
    }

    let seq = s.next_seq;
    s.next_seq += 1;
    channel.order.push_back(env.id.clone());
    channel.by_id.insert(
        env.id.clone(),
        Stored {
            seq,
            env: env.clone(),
        },
    );
    while channel.order.len() > cfg.max_backlog {
        if let Some(old) = channel.order.pop_front() {
            channel.by_id.remove(&old);
        }
    }

    let out = text(&ServerFrame::Msg { env: env.clone() });
    // Seul l'émetteur réseau est exclu de la diffusion : l'hôte et le pont ne sont pas des clients
    let skip = match origin {
        Origin::Client(id) => Some(*id),
        Origin::Host | Origin::Bridge => None,
    };

    // On ne peut pas retirer de `clients` pendant qu'on l'itère : on collecte, on retire après
    let mut evicted: Vec<u64> = Vec::new();
    for (id, client) in s.clients.iter() {
        if Some(*id) != skip && client.channels.contains(&env.channel_id) {
            match client.tx.try_send(out.clone()) {
                Ok(()) => {}
                Err(TrySendError::Full(_)) => {
                    client.evict.notify_one();
                    evicted.push(*id);
                }
                // La tâche du client est déjà terminée : juste nettoyer
                Err(TrySendError::Closed(_)) => evicted.push(*id),
            }
        }
    }
    for id in evicted {
        s.clients.remove(&id);
    }

    // L'hôte reçoit ce que disent les autres ; ses propres messages ne lui reviennent pas, ni
    // ceux que le pont vient de descendre (il les remonterait au serveur : boucle).
    if matches!(origin, Origin::Client(_)) {
        let _ = s.events.send(env);
    }
    Ok(true)
}
```

```rust
//crates\chat\relay\src\host.rs
use std::collections::{HashMap, HashSet};
use std::fmt;
use std::sync::Mutex;

use serde::{Deserialize, Serialize, Serializer};
use tokio::sync::broadcast;

use crate::hub::{start, HubConfig, HubHandle, StartError};
use crate::protocol::Envelope;

/// Paramètres de l'hôte. Aucune notion métier : le profil (classe, salle, DM) les calcule en amont.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HostOptions {
    pub token: String,
    pub host_user_id: Option<String>,
    pub members: Option<HashMap<String, Vec<String>>>,
    /// 0 = port libre
    pub port: u16,
    /// Défaut 0.0.0.0 : les autres appareils doivent pouvoir joindre l'hôte
    pub bind: Option<String>,
    pub max_connections: Option<usize>,
    pub max_pending_hello: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Running {
    pub host: String,
    pub port: u16,
}

#[derive(Debug)]
pub enum HostError {
    AlreadyStarted,
    NotRunning,
    HostNotInMembers(String),
    BadOptions(String),
    Start(StartError),
    /// Refus de `post_as_host` ou de `post_relayed` : la raison du relais (`not_member`,
    /// `bad_content`, `bad_author`, `no_host`…)
    Rejected(&'static str),
}

impl HostError {
    /// Code stable lisible par machine, identique à `RelayHostError` côté TypeScript.
    pub fn code(&self) -> &'static str {
        match self {
            Self::AlreadyStarted => "AlreadyStarted",
            Self::NotRunning => "NotRunning",
            Self::HostNotInMembers(_) => "HostNotInMembers",
            Self::BadOptions(_) => "BadOptions",
            Self::Start(StartError::PortInUse { .. }) => "PortInUse",
            Self::Start(StartError::PermissionDenied { .. }) => "PermissionDenied",
            Self::Start(StartError::AddressNotAvailable { .. }) => "AddressNotAvailable",
            Self::Start(StartError::Io(_)) => "StartFailed",
            Self::Rejected(reason) => reason,
        }
    }
}

impl fmt::Display for HostError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::AlreadyStarted => write!(f, "Un serveur local est déjà ouvert."),
            Self::NotRunning => write!(f, "Aucun serveur local n'est ouvert."),
            Self::HostNotInMembers(h) => write!(f, "L'hôte « {h} » ne figure dans aucun canal autorisé."),
            Self::BadOptions(m) => write!(f, "Paramètres invalides : {m}"),
            Self::Start(e) => write!(f, "{e}"),
            Self::Rejected(r) => write!(f, "Message refusé : {r}"),
        }
    }
}

impl std::error::Error for HostError {}

/// Forme transmise à l'interface : `{ code, message }`.
impl Serialize for HostError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        struct Dto {
            code: &'static str,
            message: String,
        }
        Dto {
            code: self.code(),
            message: self.to_string(),
        }
        .serialize(s)
    }
}

struct Active {
    handle: HubHandle,
    running: Running,
}

/// Un seul relais à la fois. `start` et `stop` sont sérialisés (`lifecycle`) : deux `start`
/// simultanés n'en laissent passer qu'un, et `stop` attend la fin d'un `start` en cours.
/// `post`, `post_relayed`, `snapshot` et `subscribe` sont synchrones et ne prennent que le
/// verrou d'état.
#[derive(Default)]
pub struct HostService {
    lifecycle: tokio::sync::Mutex<()>,
    active: Mutex<Option<Active>>,
}

fn validate(o: &HostOptions) -> Result<(), HostError> {
    let bad = |m: &str| HostError::BadOptions(m.into());
    if o.token.is_empty() {
        return Err(bad("jeton vide"));
    }
    if o.max_connections == Some(0) {
        return Err(bad("max_connections doit être >= 1"));
    }
    if o.max_pending_hello == Some(0) {
        return Err(bad("max_pending_hello doit être >= 1"));
    }
    if o.host_user_id.as_deref() == Some("") {
        return Err(bad("identifiant d'hôte vide"));
    }
    // Refus avant lancement : sinon chaque `post` échouerait plus tard en `not_member`
    if let (Some(host), Some(members)) = (&o.host_user_id, &o.members) {
        if !members.values().any(|users| users.contains(host)) {
            return Err(HostError::HostNotInMembers(host.clone()));
        }
    }
    Ok(())
}

impl HostService {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn start(&self, o: HostOptions) -> Result<Running, HostError> {
        let _life = self.lifecycle.lock().await;
        if self.active.lock().unwrap().is_some() {
            return Err(HostError::AlreadyStarted);
        }
        validate(&o)?;

        let HostOptions {
            token,
            host_user_id,
            members,
            port,
            bind,
            max_connections,
            max_pending_hello,
        } = o;

        let mut cfg = HubConfig::new(token);
        cfg.host_user_id = host_user_id;
        cfg.members = members.map(|m| {
            m.into_iter()
                .map(|(channel, users)| (channel, users.into_iter().collect::<HashSet<_>>()))
                .collect()
        });
        if let Some(n) = max_connections {
            cfg.max_connections = n;
        }
        if let Some(n) = max_pending_hello {
            cfg.max_pending_hello = n;
        }

        let bind = bind.unwrap_or_else(|| "0.0.0.0".into());
        let handle = start(cfg, &format!("{bind}:{port}"))
            .await
            .map_err(HostError::Start)?;

        let running = Running {
            host: handle.addr.ip().to_string(),
            port: handle.addr.port(),
        };
        *self.active.lock().unwrap() = Some(Active {
            handle,
            running: running.clone(),
        });
        Ok(running)
    }

    /// Idempotent : sans effet si rien n'est ouvert. Rend le port avant de retourner.
    pub async fn stop(&self) {
        let _life = self.lifecycle.lock().await;
        let active = self.active.lock().unwrap().take();
        if let Some(a) = active {
            a.handle.stop().await;
        }
    }

    pub fn current(&self) -> Option<Running> {
        self.active.lock().unwrap().as_ref().map(|a| a.running.clone())
    }

    fn with<T>(&self, f: impl FnOnce(&HubHandle) -> T) -> Result<T, HostError> {
        let guard = self.active.lock().unwrap();
        guard
            .as_ref()
            .map(|a| f(&a.handle))
            .ok_or(HostError::NotRunning)
    }

    /// Ok(true) = nouveau message, Ok(false) = déjà connu.
    pub fn post(&self, env: Envelope) -> Result<bool, HostError> {
        self.with(|h| h.post_as_host(env))?.map_err(HostError::Rejected)
    }

    /// Message d'un AUTRE auteur que le pont fait descendre du serveur central : inséré et
    /// rediffusé aux clients du canal, jamais rendu par `subscribe` (voir `HubHandle::post_relayed`).
    /// Ok(true) = nouveau message, Ok(false) = déjà connu.
    pub fn post_relayed(&self, env: Envelope) -> Result<bool, HostError> {
        self.with(|h| h.post_relayed(env))?.map_err(HostError::Rejected)
    }

    pub fn snapshot(&self) -> Result<Vec<Envelope>, HostError> {
        self.with(|h| h.snapshot())
    }

    /// Nombre d'appareils connectés au relais. L'hôte n'est pas un client : il passe par
    /// l'API locale et n'est pas compté.
    pub fn peer_count(&self) -> Result<usize, HostError> {
        self.with(|h| h.peer_count())
    }

    /// Messages acceptés depuis le réseau (jamais ceux de l'hôte, ni ceux du pont).
    /// Se ferme (`Closed`) à l'arrêt.
    pub fn subscribe(&self) -> Result<broadcast::Receiver<Envelope>, HostError> {
        self.with(|h| h.subscribe())
    }
}
```

```rust
//crates\chat\relay\tests\relayed.rs
use std::collections::HashMap;
use std::time::Duration;

use chat_relay::{Envelope, HostOptions, HostService, Running};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::net::TcpStream;
use tokio::sync::broadcast::error::TryRecvError;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

// Messages d'autres auteurs que le pont fait descendre du serveur central (`post_relayed`).

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;

fn opts() -> HostOptions {
    HostOptions {
        token: "tok".into(),
        bind: Some("127.0.0.1".into()),
        host_user_id: Some("prof".into()),
        ..Default::default()
    }
}

fn env(id: &str, channel: &str, author: &str) -> Envelope {
    Envelope {
        v: 1,
        id: id.into(),
        channel_id: channel.into(),
        author_id: author.into(),
        author_name: None,
        content: "salut".into(),
        parent_id: None,
        created_at: "2026-12-05T10:00:00.000Z".into(),
        sig: None,
    }
}

fn members(pairs: &[(&str, &[&str])]) -> HashMap<String, Vec<String>> {
    pairs
        .iter()
        .map(|(c, us)| (c.to_string(), us.iter().map(|u| u.to_string()).collect()))
        .collect()
}

async fn send(ws: &mut Ws, v: Value) {
    ws.send(Message::Text(v.to_string())).await.unwrap();
}

async fn next(ws: &mut Ws) -> Value {
    loop {
        let m = tokio::time::timeout(Duration::from_secs(3), ws.next())
            .await
            .expect("délai")
            .expect("flux fermé")
            .expect("erreur de socket");
        if let Message::Text(t) = m {
            return serde_json::from_str(&t).unwrap();
        }
    }
}

/// Rien ne arrive pendant un court délai
async fn silent(ws: &mut Ws) -> bool {
    tokio::time::timeout(Duration::from_millis(300), ws.next())
        .await
        .is_err()
}

async fn connect(run: &Running) -> Ws {
    let url = format!("ws://127.0.0.1:{}", run.port);
    tokio::time::timeout(Duration::from_secs(3), connect_async(url.as_str()))
        .await
        .expect("délai de connexion")
        .expect("connexion")
        .0
}

/// Ouvre une connexion, dit bonjour, rend la socket ET le `welcome`
async fn join_with_welcome(run: &Running, user: &str, channels: &[&str]) -> (Ws, Value) {
    let mut ws = connect(run).await;
    send(
        &mut ws,
        json!({"t":"hello","token":"tok","userId":user,"channels":channels,"known":[]}),
    )
    .await;
    let welcome = next(&mut ws).await;
    assert_eq!(welcome["t"], "welcome", "{welcome}");
    (ws, welcome)
}

async fn join(run: &Running, user: &str, channels: &[&str]) -> Ws {
    join_with_welcome(run, user, channels).await.0
}

#[tokio::test]
async fn un_message_d_un_autre_auteur_est_insere_et_diffuse_aux_clients_du_canal() {
    let host = HostService::new();
    let run = host.start(opts()).await.unwrap();
    let mut a = join(&run, "a", &["c1"]).await;
    let mut b = join(&run, "b", &["c2"]).await;

    assert!(host.post_relayed(env("r1", "c1", "autre-lan")).unwrap());

    let m = next(&mut a).await;
    assert_eq!(m["t"], "msg");
    assert_eq!(m["env"]["id"], "r1");
    assert_eq!(m["env"]["authorId"], "autre-lan", "l'auteur reste celui du message");
    assert!(silent(&mut b).await, "un client d'un autre canal ne reçoit rien");
    host.stop().await;
}

#[tokio::test]
async fn le_message_relaye_n_est_pas_emis_sur_subscribe() {
    let host = HostService::new();
    let run = host.start(opts()).await.unwrap();
    let mut rx = host.subscribe().unwrap();
    let mut a = join(&run, "a", &["c1"]).await;

    assert!(host.post_relayed(env("r1", "c1", "autre-lan")).unwrap());
    assert_eq!(next(&mut a).await["env"]["id"], "r1");

    // Un message réseau, lui, est bien rendu à l'hôte : le premier reçu est donc le sien
    send(
        &mut a,
        json!({"t":"msg","env":{"v":1,"id":"a1","channelId":"c1","authorId":"a","content":"salut","createdAt":"2026-12-05T10:00:00.000Z"}}),
    )
    .await;
    assert_eq!(next(&mut a).await["t"], "ack");
    let got = tokio::time::timeout(Duration::from_secs(3), rx.recv())
        .await
        .expect("délai")
        .unwrap();
    assert_eq!(got.id, "a1");
    assert!(matches!(rx.try_recv(), Err(TryRecvError::Empty)), "r1 n'a jamais été émis");
    host.stop().await;
}

#[tokio::test]
async fn un_doublon_n_est_ni_reinsere_ni_rediffuse() {
    let host = HostService::new();
    let run = host.start(opts()).await.unwrap();
    let mut a = join(&run, "a", &["c1"]).await;

    assert!(host.post_relayed(env("r1", "c1", "autre-lan")).unwrap());
    assert!(!host.post_relayed(env("r1", "c1", "autre-lan")).unwrap(), "doublon : Ok(false)");

    assert_eq!(next(&mut a).await["env"]["id"], "r1");
    assert!(silent(&mut a).await, "le doublon n'est pas rediffusé");
    assert_eq!(host.snapshot().unwrap().len(), 1);
    host.stop().await;
}

#[tokio::test]
async fn un_nouvel_arrivant_recoit_le_message_relaye_dans_son_welcome() {
    let host = HostService::new();
    let run = host.start(opts()).await.unwrap();
    assert!(host.post_relayed(env("r1", "c1", "autre-lan")).unwrap());

    let (_a, welcome) = join_with_welcome(&run, "a", &["c1"]).await;

    let ids: Vec<&str> = welcome["backlog"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, vec!["r1"]);
    host.stop().await;
}

#[tokio::test]
async fn canal_hors_members_refuse_mais_auteur_hors_members_accepte() {
    let host = HostService::new();
    host.start(HostOptions {
        members: Some(members(&[("c1", &["prof", "a"])])),
        ..opts()
    })
    .await
    .unwrap();

    // Le canal doit être connu du salon...
    assert_eq!(host.post_relayed(env("r1", "c2", "autre-lan")).unwrap_err().code(), "not_member");
    // ... mais l'auteur, venu d'un autre réseau, n'a pas à figurer dans `members`
    assert!(host.post_relayed(env("r2", "c1", "autre-lan")).unwrap());
    host.stop().await;
}

#[tokio::test]
async fn auteur_vide_ou_trop_long_refuse_bad_author() {
    let host = HostService::new();
    host.start(opts()).await.unwrap();

    assert_eq!(host.post_relayed(env("r1", "c1", "")).unwrap_err().code(), "bad_author");
    assert_eq!(
        host.post_relayed(env("r2", "c1", &"x".repeat(65))).unwrap_err().code(),
        "bad_author"
    );
    assert!(host.post_relayed(env("r3", "c1", &"x".repeat(64))).unwrap(), "64 caractères : accepté");
    host.stop().await;
}

#[tokio::test]
async fn forme_et_contenu_sont_controles_comme_pour_l_hote() {
    let host = HostService::new();
    host.start(opts()).await.unwrap();

    let mut bad_version = env("r1", "c1", "autre-lan");
    bad_version.v = 2;
    assert_eq!(host.post_relayed(bad_version).unwrap_err().code(), "bad_version");

    assert_eq!(host.post_relayed(env("", "c1", "autre-lan")).unwrap_err().code(), "bad_id");
    assert_eq!(host.post_relayed(env("r2", "", "autre-lan")).unwrap_err().code(), "bad_channel");

    let mut blank = env("r3", "c1", "autre-lan");
    blank.content = "   ".into();
    assert_eq!(host.post_relayed(blank).unwrap_err().code(), "bad_content");

    let mut long = env("r4", "c1", "autre-lan");
    long.content = "x".repeat(4001);
    assert_eq!(host.post_relayed(long).unwrap_err().code(), "bad_content");

    assert!(host.snapshot().unwrap().is_empty(), "rien n'a été gardé");
    host.stop().await;
}

#[tokio::test]
async fn un_message_de_l_hote_revenu_du_serveur_est_dedoublonne() {
    let host = HostService::new();
    host.start(opts()).await.unwrap();

    assert!(host.post(env("h1", "c1", "prof")).unwrap());
    // Même id : l'écho de son propre message, renvoyé par le serveur
    assert!(!host.post_relayed(env("h1", "c1", "prof")).unwrap());
    // Un autre appareil de l'hôte : nouveau message, accepté
    assert!(host.post_relayed(env("h2", "c1", "prof")).unwrap());
    assert_eq!(host.snapshot().unwrap().len(), 2);
    host.stop().await;
}

#[tokio::test]
async fn un_client_reseau_ne_peut_toujours_pas_changer_d_auteur() {
    let host = HostService::new();
    let run = host.start(opts()).await.unwrap();
    let mut a = join(&run, "a", &["c1"]).await;

    send(
        &mut a,
        json!({"t":"msg","env":{"v":1,"id":"x1","channelId":"c1","authorId":"autre-lan","content":"salut","createdAt":"2026-12-05T10:00:00.000Z"}}),
    )
    .await;

    let reply = next(&mut a).await;
    assert_eq!(reply["t"], "reject");
    assert_eq!(reply["reason"], "author_mismatch");
    host.stop().await;
}

#[tokio::test]
async fn sans_relais_ouvert_le_refus_est_not_running() {
    let host = HostService::new();
    assert_eq!(host.post_relayed(env("r1", "c1", "autre-lan")).unwrap_err().code(), "NotRunning");
}
```

```rust
//apps\chat\src-tauri\src\lib.rs
mod keepalive;
mod lan;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        // Service de premier plan Android qui garde le relais en vie (sans effet sur bureau)
        .plugin(keepalive::init())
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

```rust
//apps\chat\src-tauri\src\lan.rs
use std::collections::HashMap;
use std::sync::Mutex;

use crate::keepalive::{KeepAlive, KeepAliveStatus};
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
}
```

```ts
//apps\chat\src\native\host.ts
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type { Envelope, HostBridge } from '@attendancy/chat'
import type { HubController, HubInfo, HubStartOptions } from '@attendancy/ui'

// Couche native de l'hôte : le relais (commandes lan_host_*) vu par l'interface sous la forme
// de HubController (HostLan) et de HostBridge (transport local de l'hôte).
// Noms d'événements : identiques côté Rust (src-tauri/src/lan.rs).
const EVENT_MESSAGE = 'lan-host-message'
const EVENT_RESYNC = 'lan-host-resync'

// Annonce du salon sur le réseau (balise UDP) : tant que le relais est ouvert, la couche native
// diffuse `name` et le port toutes les 2 s, pour que les invités le trouvent sans saisir d'adresse.
export type HostAnnounce = { name: string; room: string }

// Ouvre le relais, avec ou sans annonce. HubController.start n'a pas d'annonce : la séance de la
// page /local passe par le QR, pas par la découverte.
export const tauriHostStart = (options: HubStartOptions & { announce?: HostAnnounce }) =>
  invoke<HubInfo>('lan_host_start', { options })

export const tauriHub: HubController = {
  start: tauriHostStart,
  stop: () => invoke<void>('lan_host_stop'),
  // Même type que HubController.current : il porte aussi le jeton et l'identifiant de séance
  current: () => invoke<Awaited<ReturnType<HubController['current']>>>('lan_host_current'),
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
  onResync: (cb) => {
    const off = subscribe<null>(EVENT_RESYNC, () => cb())
    // Retour au premier plan : les événements émis pendant la pause de la WebView sont perdus
    const onVisible = () => {
      if (document.visibilityState === 'visible') cb()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      off()
      document.removeEventListener('visibilitychange', onVisible)
    }
  },
  snapshot: async () => {
    await Promise.allSettled([...registrations])
    return invoke<Envelope[]>('lan_host_snapshot')
  },
}

// Descente du pont : insère dans le salon LAN un message d'un AUTRE auteur, venu du serveur
// central. Distinct de HostBridge (les messages de l'hôte lui-même) : l'auteur reste celui du
// message, l'identité du pont n'est jamais celle d'un auteur. Le relais ne rend pas ces messages
// par `onMessage` : le pont ne les remonte donc pas au serveur.
// true = nouveau message, false = déjà connu. Rejette avec { code } : raison du relais
// (`not_member`, `bad_author`, `bad_content`...) ou `NotRunning`.
export type HostRelayedBridge = {
  postRelayed(env: Envelope): Promise<boolean>
}

export const tauriHostRelayed: HostRelayedBridge = {
  postRelayed: (env) => invoke<boolean>('lan_host_post_relayed', { env }),
}

// Nombre d'appareils connectés au relais (l'hôte n'est pas un client). Lecture ponctuelle :
// le relais ne diffuse pas ce nombre.
export const tauriHostPeers = () => invoke<number>('lan_host_peers')
```

```md
<!-- crates\chat\relay\tests\MUTATIONS.md -->
# Catalogue des tests par mutation (`chat-relay`)

Ce document recense les mutations (casses volontaires) permettant de vérifier que chaque garde-fou de `crates/chat/relay` fait bien échouer un test précis.

> **Règle :** appliquer **une seule** mutation à la fois, lancer la commande associée (qui **doit échouer** avec un code de sortie non nul), puis annuler immédiatement la modification avant de passer à la suivante.

---

## 1. `src/host.rs` et `src/addr.rs` (Brique 7 — Livraison 2)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| M1 | `src/host.rs` | Retirer `if self.active.lock().unwrap().is_some() { return Err(HostError::AlreadyStarted); }` dans `HostService::start` | `second_start_refuse_stop_idempotent_et_restart_permis`, `deux_start_simultanes_un_seul_passe` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test host second_start_refuse` |
| M2 | `src/host.rs` | Retirer le bloc `if !members.values().any(|users| users.contains(host))` (`HostNotInMembers`) dans `validate` | `host_absent_de_tous_les_canaux_refuse_sans_rien_lancer` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test host host_absent_de_tous_les_canaux` |
| M3 | `src/host.rs` | Supprimer `cfg.max_connections = n;` dans `HostService::start` | `max_connections_est_applique` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test host max_connections_est_applique` |
| M4 | `src/host.rs` | Supprimer `cfg.max_pending_hello = n;` dans `HostService::start` | `max_pending_hello_est_applique` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test host max_pending_hello_est_applique` |
| M5 | `src/host.rs` | Ne pas affecter `cfg.members` dans `HostService::start` | `members_est_applique_aux_clients` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test host members_est_applique_aux_clients` |
| M6 | `src/addr.rs` | Désactiver le filtre `if is_virtual(&i.name)` dans `pick_addresses` | `addr::tests::interfaces_virtuelles_ecartees_si_un_vrai_reseau_existe` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::interfaces_virtuelles_ecartees` |
| M7 | `src/addr.rs` | Autoriser `100.64/10` (`a == 100`) dans `is_pairable` | `addr::tests::ignore_loopback_public_cgnat_et_non_specifiee` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::ignore_loopback_public_cgnat` |

---

## 2. `src/backlog.rs` et `src/hub.rs` (Étape B — `welcome` plafonné en octets)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| B1 | `src/backlog.rs` | Supprimer `if cost > budget { break; }` dans `select_backlog` | `backlog::tests::limite_exacte_respectee` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib backlog::tests::limite_exacte_respectee` |
| B2 | `src/backlog.rs` | Trier sur `created_at` au lieu de `seq` dans `select_backlog` | `backlog::tests::garde_les_plus_recents_dans_l_ordre_de_sequence` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib backlog::tests::garde_les_plus_recents` |
| B3 | `src/hub.rs` | Forcer `omitted: 0` lors de l'envoi de `ServerFrame::Welcome` dans `handle()` | `welcome_plafonne_garde_les_plus_recents_tous_canaux_et_annonce_omitted` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test welcome_plafonne` |
| B4 | `src/hub.rs` | Supprimer `s.next_seq += 1;` dans `store_and_fan_out()` | `welcome_plafonne_garde_les_plus_recents_tous_canaux_et_annonce_omitted` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test welcome_plafonne` |

---

## 3. `src/hub.rs` (Étape C — Inactivité, file bornée et `write_timeout`)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| C1 | `src/hub.rs` | Supprimer `idle.as_mut().reset(Instant::now() + cfg.idle_timeout);` dans `handle()` | `les_pings_gardent_la_connexion` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test les_pings_gardent_la_connexion` |
| C2 | `src/hub.rs` | Remplacer `cfg.idle_timeout` par `Duration::from_secs(3600)` dans `tokio::time::sleep` | `inactif_est_coupe_avec_close` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test inactif_est_coupe_avec_close` |
| C3 | `src/hub.rs` | Remplacer `mpsc::channel::<Message>(cfg.out_queue_capacity.max(1))` par `mpsc::channel::<Message>(1_000_000)` | `lecteur_lent_est_evince` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test lecteur_lent_est_evince` |
| C4 | `src/hub.rs` | Supprimer la boucle `for id in evicted { s.clients.remove(&id); }` dans `store_and_fan_out()` | `lecteur_lent_est_evince` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test lecteur_lent_est_evince` |
| C5 | `src/hub.rs` | Supprimer `close_with(&mut sink, CloseCode::Again, "slow_consumer", cfg.write_timeout).await;` dans l'arm `evict` | `lecteur_evince_recoit_close_puis_rattrape` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test lecteur_evince_recoit_close_puis_rattrape` |
| C6 | `src/hub.rs` | Dans `send_within`, remplacer `tokio::time::timeout(limit, sink.send(msg))` par `sink.send(msg)` | `ecriture_bloquee_ne_retient_pas_l_arret` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test hub_integration_test ecriture_bloquee_ne_retient_pas_l_arret` |

---

## 4. `src/beacon.rs` (Étape 4 — Balise UDP)

*(Les mutations côté contrôleur TypeScript sont recensées dans `apps/chat/src/lan/MUTATIONS.md`.)*

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| D1 | `src/beacon.rs` | Retirer `.filter(\|c\| !c.is_control())` dans `clean_name` | `beacon::tests::le_nom_est_nettoye_et_borne_a_l_envoi_comme_a_la_reception` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::le_nom_est_nettoye` |
| D2 | `src/beacon.rs` | Retirer `\|\| b.port == 0` dans `decode` | `beacon::tests::refuse_ce_qui_n_est_pas_une_balise_valide` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::refuse_ce_qui_n_est_pas_une_balise_valide` |
| D3 | `src/beacon.rs` | Remplacer `self.rooms.len() >= MAX_ROOMS` par `false` dans `RoomTable::observe` | `beacon::tests::table_bornee` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::table_bornee` |
| D4 | `src/beacon.rs` | Remplacer le `retain` de `RoomTable::expire` par `retain(\|_, _\| true)` | `beacon::tests::table_expiration_et_prolongation`, `beacon::tests::l_invite_voit_le_salon_puis_le_perd_quand_l_hote_se_tait` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::table_expiration_et_prolongation` |
| D5 | `src/beacon.rs` | Accepter le masque `/32` (`mask == u32::MAX`) dans `broadcast_of` | `beacon::tests::diffusion_du_sous_reseau`, `beacon::tests::une_interface_sans_diffusion_possible_est_ignoree` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::diffusion_du_sous_reseau` |
| D6 | `src/beacon.rs` | Remplacer `if !accept(*from.ip())` par `if false` dans `run_listener` | `beacon::tests::source_refusee_et_datagrammes_invalides_ignores` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib beacon::tests::source_refusee_et_datagrammes_invalides_ignores` |

---

## 5. `src/hub.rs` (Pont — Étape 2 : messages relayés, `post_relayed`)

Tests dans `tests/relayed.rs`.

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| E1 | `src/hub.rs` | Retirer `check_author(&env)?;` dans `HubHandle::post_relayed` | `auteur_vide_ou_trop_long_refuse_bad_author` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed auteur_vide_ou_trop_long` |
| E2 | `src/hub.rs` | Retirer le bloc `if let Some(members) = &self.cfg.members { if !members.contains_key(&env.channel_id) { ... } }` dans `post_relayed` | `canal_hors_members_refuse_mais_auteur_hors_members_accepte` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed canal_hors_members_refuse` |
| E3 | `src/hub.rs` | Dans `post_relayed`, remplacer `&Origin::Bridge` par `&Origin::Client(0)` (le message est alors émis sur `subscribe`) | `le_message_relaye_n_est_pas_emis_sur_subscribe` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed le_message_relaye_n_est_pas_emis` |
| E4 | `src/hub.rs` | Retirer `check_content(&self.cfg, &env)?;` dans `post_relayed` | `forme_et_contenu_sont_controles_comme_pour_l_hote` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed forme_et_contenu_sont_controles` |
| E5 | `src/hub.rs` | Retirer `check_shape(&env)?;` dans `post_relayed` | `forme_et_contenu_sont_controles_comme_pour_l_hote` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed forme_et_contenu_sont_controles` |
| E6 | `src/hub.rs` | Dans `ingest`, retirer le contrôle `if env.author_id != user_id { return refuse("author_mismatch"); }` (la nouvelle entrée n'a pas affaibli l'ancienne) | `un_client_reseau_ne_peut_toujours_pas_changer_d_auteur` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed un_client_reseau_ne_peut_toujours_pas` |
| E7 | `src/host.rs` | Dans `HostService::post_relayed`, appeler `h.post_as_host(env)` au lieu de `h.post_relayed(env)` | `un_message_d_un_autre_auteur_est_insere_et_diffuse_aux_clients_du_canal` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed un_message_d_un_autre_auteur` |
```

Ce qui a changé par rapport à l'existant :
- **`hub.rs`** : `post_relayed`, `check_author`, et `Origin::Bridge` (diffusé aux clients, jamais émis sur `subscribe`). Le reste du fichier est repris tel quel, les commentaires de `subscribe` et de `Origin` ont été mis à jour.
- **`host.rs`** : `HostService::post_relayed`, et la doc de `Rejected` et de `subscribe` complétée.
- **Test d'E6** : il vérifie que l'ancien garde-fou `author_mismatch` du chemin réseau est intact. Un test existant le couvre peut-être déjà, je n'ai pas relu les 900 lignes de `hub_integration_test.rs`.
- **Tests Rust** : lance-les avec `cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed`. Je n'ai pas compilé le crate `apps/chat/src-tauri`.

Dis-moi ce qui casse à l'exécution. Ensuite vient l'étape 4 (descente depuis le serveur et redistribution au LAN), pour laquelle je te propose d'abord un plan.