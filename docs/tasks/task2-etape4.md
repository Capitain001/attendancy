Étape 4 livrée. La partie Rust de la balise est compilée et testée ici (20 tests). Le contrôleur TypeScript est testé (7 tests, `tsc` strict). Je n'ai pas pu compiler ni lancer la colle Tauri (`lan.rs`), `session.ts`, `LanPage.tsx` ni les deux fichiers de `native/`, faute d'environnement Tauri et React.

**Principe.**
- L'hôte annonce `{port, nom}` par UDP toutes les 2 s sur la diffusion de chaque réseau local, avec les mêmes interfaces que pour l'appairage.
- L'invité écoute sur le port 47801 et prend l'adresse source du datagramme comme adresse de l'hôte. Rien à saisir, et le cas d'un hôte à plusieurs interfaces est réglé.
- Un salon silencieux depuis 6 s disparaît de la liste.
- La balise ne donne accès à rien : le salon exige toujours son jeton.
- La saisie manuelle reste en repli.

**Vérifications faites ici.**
- Rust : crate d'essai, `cargo` 1.75, `tokio` figé en 1.38. Six casses volontaires sur sept ont fait échouer un test : filtre des caractères de contrôle, port nul, borne de la table, expiration, diffusion en /32 et filtre de l'adresse source.
- La septième casse ne se voit pas dans les tests : le retrait des sockets d'un réseau disparu dans `run_announcer`. Ce n'est qu'une fuite de ressource sans effet visible. Je n'ai pas écrit de test pour elle, parce qu'un test portable demanderait de lier une seconde adresse de boucle locale (127.0.0.2), ce que macOS ne fait pas par défaut.
- Les tests réseau passent par la boucle locale. Une vraie diffusion de sous-réseau n'est pas testée.

## `crates/chat/relay/src/beacon.rs` (nouveau)

```rust
//crates\chat\relay\src\beacon.rs
use std::collections::HashMap;
use std::io;
use std::net::{Ipv4Addr, SocketAddr};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tokio::net::UdpSocket;

use crate::addr::{pick_addresses, Iface};

// Balise UDP : l'hôte annonce son salon sur chaque réseau local, les invités l'écoutent. Rien à
// saisir : l'adresse de l'hôte est celle d'où vient la balise (adresse source du datagramme),
// ce qui règle aussi le cas d'un hôte à plusieurs interfaces. Tout datagramme reçu est NON
// FIABLE : taille, format et adresse source sont vérifiés avant d'être affichés.
//
// La balise ne donne accès à rien : le salon exige toujours son jeton, comme avant. Elle dit
// seulement « un salon existe là ». Durées en millisecondes dans les noms de constantes.

/// Port UDP des balises, fixe : tous les appareils l'écoutent. Distinct du port TCP du relais.
pub const BEACON_PORT: u16 = 47801;
/// Une balise toutes les 2 s tant que le salon est ouvert
pub const ANNOUNCE_INTERVAL: Duration = Duration::from_secs(2);
/// Un salon sans balise depuis 6 s (trois manquées) disparaît de la liste
pub const ROOM_TTL: Duration = Duration::from_secs(6);

const APP_ID: &str = "attendancy-lan";
const VERSION: u8 = 1;
// Au-delà, le datagramme est ignoré sans être lu : une balise légitime tient dans 300 octets
const MAX_DATAGRAM: usize = 512;
const MAX_NAME: usize = 50;
const MAX_ROOM: usize = 64;
// Nombre de salons gardés : borne la mémoire face à des balises aux sources usurpées
const MAX_ROOMS: usize = 64;
const DEFAULT_NAME: &str = "Salon";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Beacon {
    pub app: String,
    pub v: u8,
    /// Identifiant du salon (le même que celui des enveloppes) : l'invité ignore les autres
    pub room: String,
    /// Nom de l'hôte, pour l'affichage
    pub name: String,
    /// Port TCP du relais
    pub port: u16,
}

// Nom affichable : sans caractère de contrôle, borné, jamais vide
fn clean_name(raw: &str) -> String {
    let name: String = raw.chars().filter(|c| !c.is_control()).take(MAX_NAME).collect();
    let name = name.trim();
    if name.is_empty() {
        DEFAULT_NAME.to_string()
    } else {
        name.to_string()
    }
}

impl Beacon {
    pub fn new(room: impl Into<String>, name: impl Into<String>, port: u16) -> Self {
        let room: String = room.into().chars().take(MAX_ROOM).collect();
        Self {
            app: APP_ID.into(),
            v: VERSION,
            room,
            name: clean_name(&name.into()),
            port,
        }
    }
}

pub fn encode(beacon: &Beacon) -> Vec<u8> {
    serde_json::to_vec(beacon).unwrap_or_default()
}

/// None = pas une balise de cette application, ou balise invalide.
pub fn decode(bytes: &[u8]) -> Option<Beacon> {
    if bytes.len() > MAX_DATAGRAM {
        return None;
    }
    let b: Beacon = serde_json::from_slice(bytes).ok()?;
    if b.app != APP_ID
        || b.v != VERSION
        || b.port == 0
        || b.room.is_empty()
        || b.room.chars().count() > MAX_ROOM
    {
        return None;
    }
    Some(Beacon {
        name: clean_name(&b.name),
        ..b
    })
}

/// Interface réseau vue de l'appareil, avec son masque (la liste réelle vient de if-addrs).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetIface {
    pub name: String,
    pub ip: Ipv4Addr,
    pub netmask: Ipv4Addr,
}

/// Où envoyer : `local` est l'adresse de l'interface qui émet (la balise part de CE réseau),
/// `dest` l'adresse de diffusion de son sous-réseau.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Target {
    pub local: Ipv4Addr,
    pub dest: SocketAddr,
}

/// Adresse de diffusion du sous-réseau. None sans diffusion possible : masque /32 (un seul hôte)
/// ou masque nul.
pub fn broadcast_of(ip: Ipv4Addr, netmask: Ipv4Addr) -> Option<Ipv4Addr> {
    let mask = u32::from(netmask);
    if mask == u32::MAX || mask == 0 {
        return None;
    }
    Some(Ipv4Addr::from(u32::from(ip) | !mask))
}

/// Réseaux sur lesquels annoncer : les mêmes que ceux publiés pour l'appairage (`pick_addresses` :
/// points d'accès et réseaux locaux, à défaut link-local, à défaut virtuelles), chacun avec sa
/// diffusion de sous-réseau. Une interface sans diffusion possible est ignorée.
pub fn beacon_targets(ifaces: &[NetIface], port: u16) -> Vec<Target> {
    let plain: Vec<Iface> = ifaces
        .iter()
        .map(|i| Iface {
            name: i.name.clone(),
            ip: i.ip,
        })
        .collect();

    pick_addresses(&plain)
        .into_iter()
        .filter_map(|candidate| {
            let iface = ifaces.iter().find(|i| i.ip == candidate.ip)?;
            let broadcast = broadcast_of(iface.ip, iface.netmask)?;
            Some(Target {
                local: iface.ip,
                dest: SocketAddr::from((broadcast, port)),
            })
        })
        .collect()
}

/// Salon vu sur le réseau, tel que transmis à l'interface.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DiscoveredRoom {
    /// Adresse d'où vient la balise : celle où se connecter
    pub host: String,
    pub port: u16,
    pub name: String,
    pub room: String,
}

/// Salons vus récemment. Pure (l'heure est passée en argument) : testable sans attendre.
pub struct RoomTable {
    ttl: Duration,
    rooms: HashMap<(Ipv4Addr, u16), (DiscoveredRoom, Instant)>,
}

impl RoomTable {
    pub fn new(ttl: Duration) -> Self {
        Self {
            ttl,
            rooms: HashMap::new(),
        }
    }

    /// true si la liste visible change (nouveau salon, ou nom modifié) : une balise répétée
    /// ne fait que prolonger la vie du salon.
    pub fn observe(&mut self, source: Ipv4Addr, beacon: Beacon, now: Instant) -> bool {
        let key = (source, beacon.port);
        if !self.rooms.contains_key(&key) && self.rooms.len() >= MAX_ROOMS {
            return false;
        }
        let room = DiscoveredRoom {
            host: source.to_string(),
            port: beacon.port,
            name: beacon.name,
            room: beacon.room,
        };
        match self.rooms.insert(key, (room.clone(), now)) {
            Some((previous, _)) => previous != room,
            None => true,
        }
    }

    /// true si au moins un salon a disparu
    pub fn expire(&mut self, now: Instant) -> bool {
        let ttl = self.ttl;
        let before = self.rooms.len();
        self.rooms
            .retain(|_, (_, seen)| now.saturating_duration_since(*seen) < ttl);
        self.rooms.len() != before
    }

    /// Triée (nom, adresse, port) : l'ordre ne saute pas d'une balise à l'autre
    pub fn list(&self) -> Vec<DiscoveredRoom> {
        let mut rooms: Vec<DiscoveredRoom> = self.rooms.values().map(|(room, _)| room.clone()).collect();
        rooms.sort_by(|a, b| (&a.name, &a.host, a.port).cmp(&(&b.name, &b.host, b.port)));
        rooms
    }
}

async fn bind_sender(local: Ipv4Addr) -> io::Result<UdpSocket> {
    let socket = UdpSocket::bind((local, 0)).await?;
    socket.set_broadcast(true)?;
    Ok(socket)
}

/// Annonce `beacon` toutes les `interval`, sur les réseaux que rend `resolve` à CHAQUE tour :
/// un partage de connexion activé ou un Wi-Fi perdu en cours de séance est suivi. Tourne
/// jusqu'à ce que la tâche soit abandonnée (`abort`). Une erreur d'envoi n'arrête rien : le
/// réseau peut revenir au tour suivant.
pub async fn run_announcer(
    resolve: impl Fn() -> Vec<Target> + Send + 'static,
    beacon: Beacon,
    interval: Duration,
) {
    let payload = encode(&beacon);
    let mut sockets: HashMap<Ipv4Addr, UdpSocket> = HashMap::new();
    let mut tick = tokio::time::interval(interval);

    loop {
        tick.tick().await;
        let targets = resolve();
        // Réseaux disparus : leur socket est rendue
        sockets.retain(|ip, _| targets.iter().any(|t| t.local == *ip));

        for target in &targets {
            if !sockets.contains_key(&target.local) {
                match bind_sender(target.local).await {
                    Ok(socket) => {
                        sockets.insert(target.local, socket);
                    }
                    Err(_) => continue,
                }
            }
            if let Some(socket) = sockets.get(&target.local) {
                let _ = socket.send_to(&payload, target.dest).await;
            }
        }
    }
}

/// Ouvre l'écoute. Séparée de `run_listener` : un échec (port déjà pris) est signalé tout de suite
/// à l'appelant, au lieu de se perdre dans une tâche de fond.
pub async fn bind_listener(port: u16) -> io::Result<UdpSocket> {
    UdpSocket::bind((Ipv4Addr::UNSPECIFIED, port)).await
}

/// Écoute les balises et rend la liste des salons à chaque changement. `accept` filtre l'adresse
/// source (en production : `is_pairable`, réseaux locaux seulement). Tourne jusqu'à `abort` ;
/// abandonner la tâche rend le port.
pub async fn run_listener(
    socket: UdpSocket,
    accept: fn(Ipv4Addr) -> bool,
    ttl: Duration,
    on_change: impl Fn(Vec<DiscoveredRoom>) + Send + 'static,
) {
    let mut table = RoomTable::new(ttl);
    // Plus grand que MAX_DATAGRAM : un datagramme trop long est lu en entier puis rejeté par
    // decode(), sans erreur de lecture (certains systèmes en renvoient une quand il est tronqué)
    let mut buf = [0u8; 2048];
    let mut sweep = tokio::time::interval((ttl / 4).max(Duration::from_millis(50)));

    loop {
        tokio::select! {
            received = socket.recv_from(&mut buf) => match received {
                Ok((len, SocketAddr::V4(from))) => {
                    if !accept(*from.ip()) {
                        continue;
                    }
                    if let Some(beacon) = decode(&buf[..len]) {
                        if table.observe(*from.ip(), beacon, Instant::now()) {
                            on_change(table.list());
                        }
                    }
                }
                Ok(_) => {}
                // Erreur de lecture : on ne tourne pas à vide
                Err(_) => tokio::time::sleep(Duration::from_millis(100)).await,
            },
            _ = sweep.tick() => {
                if table.expire(Instant::now()) {
                    on_change(table.list());
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::sync::mpsc;

    fn ip(a: u8, b: u8, c: u8, d: u8) -> Ipv4Addr {
        Ipv4Addr::new(a, b, c, d)
    }

    fn beacon() -> Beacon {
        Beacon::new("salon-1", "Prof", 47800)
    }

    fn net(name: &str, addr: [u8; 4], mask: [u8; 4]) -> NetIface {
        NetIface {
            name: name.into(),
            ip: Ipv4Addr::from(addr),
            netmask: Ipv4Addr::from(mask),
        }
    }

    // ───────────── encodage ─────────────

    #[test]
    fn aller_retour() {
        let b = beacon();
        assert_eq!(decode(&encode(&b)), Some(b));
    }

    #[test]
    fn le_nom_est_nettoye_et_borne_a_l_envoi_comme_a_la_reception() {
        let b = Beacon::new("r", "  Pro\u{0007}f\n  ", 1);
        assert_eq!(b.name, "Prof");
        assert_eq!(Beacon::new("r", "x".repeat(200), 1).name.chars().count(), MAX_NAME);
        assert_eq!(Beacon::new("r", "   ", 1).name, DEFAULT_NAME);

        // Un pair malveillant n'est pas passé par `new` : la réception nettoie aussi
        let raw = br#"{"app":"attendancy-lan","v":1,"room":"r","name":"A\u0000B\u001b","port":5}"#;
        assert_eq!(decode(raw).unwrap().name, "AB");
    }

    #[test]
    fn le_nom_compte_des_caracteres_pas_des_octets() {
        let name = "é".repeat(80);
        assert_eq!(Beacon::new("r", name, 1).name.chars().count(), MAX_NAME);
    }

    #[test]
    fn refuse_ce_qui_n_est_pas_une_balise_valide() {
        let ok = |s: &str| decode(s.as_bytes()).is_some();
        assert!(ok(r#"{"app":"attendancy-lan","v":1,"room":"r","name":"n","port":5}"#));
        assert!(!ok(r#"{"app":"autre","v":1,"room":"r","name":"n","port":5}"#));
        assert!(!ok(r#"{"app":"attendancy-lan","v":2,"room":"r","name":"n","port":5}"#));
        assert!(!ok(r#"{"app":"attendancy-lan","v":1,"room":"r","name":"n","port":0}"#));
        assert!(!ok(r#"{"app":"attendancy-lan","v":1,"room":"","name":"n","port":5}"#));
        assert!(!ok(&format!(
            r#"{{"app":"attendancy-lan","v":1,"room":"{}","name":"n","port":5}}"#,
            "r".repeat(65)
        )));
        assert!(!ok("pas du json"));
        assert!(!ok(""));
        assert!(!ok(r#"{"app":"attendancy-lan"}"#));
    }

    #[test]
    fn refuse_un_datagramme_trop_gros() {
        let mut big = encode(&beacon());
        big.resize(MAX_DATAGRAM + 1, b' ');
        assert!(decode(&big).is_none());
    }

    #[test]
    fn une_balise_maximale_tient_dans_la_limite() {
        let b = Beacon::new("r".repeat(64), "n".repeat(50), 65535);
        assert!(encode(&b).len() < MAX_DATAGRAM);
    }

    // ───────────── réseaux ─────────────

    #[test]
    fn diffusion_du_sous_reseau() {
        assert_eq!(broadcast_of(ip(192, 168, 1, 20), ip(255, 255, 255, 0)), Some(ip(192, 168, 1, 255)));
        assert_eq!(broadcast_of(ip(10, 1, 2, 3), ip(255, 0, 0, 0)), Some(ip(10, 255, 255, 255)));
        assert_eq!(broadcast_of(ip(172, 20, 10, 1), ip(255, 255, 255, 240)), Some(ip(172, 20, 10, 15)));
        assert_eq!(broadcast_of(ip(169, 254, 3, 4), ip(255, 255, 0, 0)), Some(ip(169, 254, 255, 255)));
        // pas de diffusion sans réseau
        assert_eq!(broadcast_of(ip(192, 168, 1, 20), ip(255, 255, 255, 255)), None);
        assert_eq!(broadcast_of(ip(192, 168, 1, 20), ip(0, 0, 0, 0)), None);
    }

    #[test]
    fn annonce_sur_les_memes_reseaux_que_l_appairage() {
        let targets = beacon_targets(
            &[
                net("lo", [127, 0, 0, 1], [255, 0, 0, 0]),
                net("docker0", [172, 17, 0, 1], [255, 255, 0, 0]),
                net("Ethernet", [192, 168, 1, 20], [255, 255, 255, 0]),
                net("Local Area Connection* 10", [192, 168, 137, 1], [255, 255, 255, 0]),
            ],
            47801,
        );
        // le point d'accès d'abord, puis le réseau local ; ni loopback ni docker
        assert_eq!(
            targets,
            vec![
                Target {
                    local: ip(192, 168, 137, 1),
                    dest: "192.168.137.255:47801".parse().unwrap()
                },
                Target {
                    local: ip(192, 168, 1, 20),
                    dest: "192.168.1.255:47801".parse().unwrap()
                },
            ]
        );
    }

    #[test]
    fn une_interface_sans_diffusion_possible_est_ignoree() {
        let targets = beacon_targets(
            &[
                net("Wi-Fi", [192, 168, 1, 20], [255, 255, 255, 255]),
                net("Ethernet", [10, 0, 0, 5], [255, 255, 255, 0]),
            ],
            47801,
        );
        assert_eq!(targets.len(), 1);
        assert_eq!(targets[0].local, ip(10, 0, 0, 5));
    }

    #[test]
    fn aucun_reseau_aucune_cible() {
        assert!(beacon_targets(&[], 47801).is_empty());
        assert!(beacon_targets(&[net("lo", [127, 0, 0, 1], [255, 0, 0, 0])], 47801).is_empty());
    }

    // ───────────── table des salons ─────────────

    #[test]
    fn table_nouveau_repete_renomme() {
        let t0 = Instant::now();
        let mut table = RoomTable::new(Duration::from_secs(6));
        let src = ip(192, 168, 1, 20);

        assert!(table.observe(src, beacon(), t0), "nouveau salon");
        assert!(!table.observe(src, beacon(), t0 + Duration::from_secs(2)), "balise répétée");
        assert!(
            table.observe(src, Beacon::new("salon-1", "Autre nom", 47800), t0 + Duration::from_secs(4)),
            "nom modifié"
        );
        assert_eq!(table.list().len(), 1);
        assert_eq!(table.list()[0].name, "Autre nom");
        assert_eq!(table.list()[0].host, "192.168.1.20");
    }

    #[test]
    fn table_expiration_et_prolongation() {
        let t0 = Instant::now();
        let mut table = RoomTable::new(Duration::from_secs(6));
        table.observe(ip(10, 0, 0, 1), beacon(), t0);
        table.observe(ip(10, 0, 0, 2), beacon(), t0 + Duration::from_secs(4));

        assert!(!table.expire(t0 + Duration::from_secs(5)), "rien d'expiré");
        // le premier est silencieux depuis 7 s, le second depuis 3 s
        assert!(table.expire(t0 + Duration::from_secs(7)));
        assert_eq!(table.list().iter().map(|r| r.host.as_str()).collect::<Vec<_>>(), vec!["10.0.0.2"]);
        assert!(!table.expire(t0 + Duration::from_secs(8)));
        assert!(table.expire(t0 + Duration::from_secs(11)));
        assert!(table.list().is_empty());
    }

    #[test]
    fn table_une_balise_prolonge_la_vie_du_salon() {
        let t0 = Instant::now();
        let mut table = RoomTable::new(Duration::from_secs(6));
        let src = ip(10, 0, 0, 1);
        table.observe(src, beacon(), t0);
        table.observe(src, beacon(), t0 + Duration::from_secs(5));
        assert!(!table.expire(t0 + Duration::from_secs(10)));
        assert!(table.expire(t0 + Duration::from_secs(12)));
    }

    #[test]
    fn table_bornee() {
        let t0 = Instant::now();
        let mut table = RoomTable::new(Duration::from_secs(6));
        for i in 0..MAX_ROOMS {
            assert!(table.observe(ip(10, 0, (i / 250) as u8, (i % 250) as u8 + 1), beacon(), t0));
        }
        assert!(!table.observe(ip(10, 9, 9, 9), beacon(), t0), "table pleine : ignoré");
        // un salon déjà connu reste mis à jour
        assert!(!table.observe(ip(10, 0, 0, 1), beacon(), t0));
        assert_eq!(table.list().len(), MAX_ROOMS);
    }

    #[test]
    fn table_deux_ports_deux_salons_ordre_stable() {
        let t0 = Instant::now();
        let mut table = RoomTable::new(Duration::from_secs(6));
        table.observe(ip(10, 0, 0, 2), Beacon::new("r", "B", 1), t0);
        table.observe(ip(10, 0, 0, 1), Beacon::new("r", "B", 2), t0);
        table.observe(ip(10, 0, 0, 3), Beacon::new("r", "A", 1), t0);
        let order: Vec<_> = table.list().iter().map(|r| (r.name.clone(), r.host.clone())).collect();
        assert_eq!(
            order,
            vec![
                ("A".into(), "10.0.0.3".into()),
                ("B".into(), "10.0.0.1".into()),
                ("B".into(), "10.0.0.2".into())
            ]
        );
    }

    // ───────────── réseau réel (boucle locale) ─────────────

    fn any_source(_: Ipv4Addr) -> bool {
        true
    }
    fn no_source(_: Ipv4Addr) -> bool {
        false
    }

    async fn listener(
        accept: fn(Ipv4Addr) -> bool,
        ttl: Duration,
    ) -> (u16, mpsc::UnboundedReceiver<Vec<DiscoveredRoom>>, tokio::task::JoinHandle<()>) {
        let socket = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let port = socket.local_addr().unwrap().port();
        let (tx, rx) = mpsc::unbounded_channel();
        let task = tokio::spawn(run_listener(socket, accept, ttl, move |rooms| {
            let _ = tx.send(rooms);
        }));
        (port, rx, task)
    }

    async fn next(rx: &mut mpsc::UnboundedReceiver<Vec<DiscoveredRoom>>) -> Vec<DiscoveredRoom> {
        tokio::time::timeout(Duration::from_secs(3), rx.recv())
            .await
            .expect("délai")
            .expect("canal fermé")
    }

    fn loopback_target(port: u16) -> Vec<Target> {
        vec![Target {
            local: Ipv4Addr::LOCALHOST,
            dest: SocketAddr::from((Ipv4Addr::LOCALHOST, port)),
        }]
    }

    #[tokio::test]
    async fn l_invite_voit_le_salon_puis_le_perd_quand_l_hote_se_tait() {
        let (port, mut rx, listener_task) = listener(any_source, Duration::from_millis(400)).await;
        let announcer = tokio::spawn(run_announcer(
            move || loopback_target(port),
            Beacon::new("salon-1", "Prof", 47800),
            Duration::from_millis(50),
        ));

        let rooms = next(&mut rx).await;
        assert_eq!(
            rooms,
            vec![DiscoveredRoom {
                host: "127.0.0.1".into(),
                port: 47800,
                name: "Prof".into(),
                room: "salon-1".into()
            }]
        );

        announcer.abort();
        assert!(next(&mut rx).await.is_empty(), "le salon disparaît après le délai");
        listener_task.abort();
    }

    #[tokio::test]
    async fn les_balises_repetees_ne_relancent_pas_la_liste() {
        let (port, mut rx, listener_task) = listener(any_source, Duration::from_secs(5)).await;
        let announcer = tokio::spawn(run_announcer(
            move || loopback_target(port),
            beacon(),
            Duration::from_millis(30),
        ));
        assert_eq!(next(&mut rx).await.len(), 1);
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert!(rx.try_recv().is_err(), "dix balises, un seul changement");
        announcer.abort();
        listener_task.abort();
    }

    #[tokio::test]
    async fn source_refusee_et_datagrammes_invalides_ignores() {
        // adresse source refusée
        let (port, mut rx, task) = listener(no_source, Duration::from_secs(5)).await;
        let announcer = tokio::spawn(run_announcer(
            move || loopback_target(port),
            beacon(),
            Duration::from_millis(30),
        ));
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert!(rx.try_recv().is_err());
        announcer.abort();
        task.abort();

        // adresse acceptée, mais contenu invalide ou trop gros
        let (port, mut rx, task) = listener(any_source, Duration::from_secs(5)).await;
        let sender = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        for junk in [&b"hello"[..], &[0u8; 1500][..], &b"{}"[..]] {
            sender.send_to(junk, ("127.0.0.1", port)).await.unwrap();
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert!(rx.try_recv().is_err());

        // la suite reste traitée
        sender.send_to(&encode(&beacon()), ("127.0.0.1", port)).await.unwrap();
        assert_eq!(next(&mut rx).await.len(), 1);
        task.abort();
    }

    #[tokio::test]
    async fn l_annonceur_suit_les_changements_de_reseau() {
        let (port, mut rx, listener_task) = listener(any_source, Duration::from_secs(5)).await;
        let online = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let flag = online.clone();
        let announcer = tokio::spawn(run_announcer(
            move || {
                if flag.load(std::sync::atomic::Ordering::SeqCst) {
                    loopback_target(port)
                } else {
                    Vec::new()
                }
            },
            beacon(),
            Duration::from_millis(30),
        ));

        // aucun réseau : rien n'est annoncé
        tokio::time::sleep(Duration::from_millis(200)).await;
        assert!(rx.try_recv().is_err());

        // le réseau apparaît : l'annonce démarre sans relancer la tâche
        online.store(true, std::sync::atomic::Ordering::SeqCst);
        assert_eq!(next(&mut rx).await.len(), 1);
        announcer.abort();
        listener_task.abort();
    }

    #[tokio::test]
    async fn abandonner_l_ecoute_rend_le_port() {
        let socket = bind_listener(0).await.unwrap();
        let port = socket.local_addr().unwrap().port();
        let task = tokio::spawn(run_listener(socket, any_source, Duration::from_secs(5), |_| {}));
        assert!(bind_listener(port).await.is_err(), "port occupé pendant l'écoute");

        task.abort();
        let _ = task.await;
        assert!(bind_listener(port).await.is_ok(), "port rendu après abort");
    }
}
```

## `crates/chat/relay/src/lib.rs` (complet)

```rust
//crates\chat\relay\src\lib.rs
pub mod addr;
pub mod backlog;
pub mod beacon;
pub mod host;
pub mod hub;
pub mod protocol;
pub mod rate;

pub use addr::{is_pairable, pick_addresses, AddrKind, Candidate, Iface};
pub use beacon::{
    beacon_targets, bind_listener, broadcast_of, decode, encode, run_announcer, run_listener, Beacon,
    DiscoveredRoom, NetIface, RoomTable, Target, ANNOUNCE_INTERVAL, BEACON_PORT, ROOM_TTL,
};
pub use host::{HostError, HostOptions, HostService, Running};
pub use hub::{start, HubConfig, HubHandle, StartError};
pub use protocol::{ClientFrame, Envelope, ServerFrame};
```

## `apps/chat/src-tauri/src/lan.rs` (complet)

```rust
//apps\chat\src-tauri\src\lan.rs
use std::collections::HashMap;
use std::sync::Mutex;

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
    let running = state.service.start(options.into()).await?;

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
pub async fn lan_host_stop(state: State<'_, LanState>) -> Result<(), LanError> {
    state.service.stop().await;
    if let Some(session) = state.session.lock().unwrap().take() {
        session.stop_tasks();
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

## `apps/chat/src-tauri/src/lib.rs` (complet)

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
            lan::lan_host_peers,
            lan::lan_discover_start,
            lan::lan_discover_stop,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

## `apps/chat/src/lan/discovery-controller.ts` (nouveau)

```ts
//apps\chat\src\lan\discovery-controller.ts
// Recherche des salons du réseau : la logique de démarrage et d'arrêt de l'écoute native,
// indépendante de Tauri (le démarrage est injecté) pour être testée. Sans cela, enchaîner
// vite « commencer, arrêter, commencer » (page quittée puis rouverte) pourrait laisser
// l'ancien démarrage arrêter l'écoute du nouveau : il n'y a qu'une écoute native.

export type DiscoveredRoom = { host: string; port: number; name: string; room: string }
export type DiscoveryProblem = { code: string; message: string }

export type DiscoveryState = {
  rooms: DiscoveredRoom[]
  // L'écoute native tourne (faux pendant son démarrage, ou après un échec)
  running: boolean
  problem: DiscoveryProblem | null
}

export const DISCOVERY_IDLE: DiscoveryState = { rooms: [], running: false, problem: null }

type Deps = {
  // Démarre l'écoute native ; rend la fonction qui l'arrête
  start: (onRooms: (rooms: DiscoveredRoom[]) => void) => Promise<() => void>
  // Seuls les salons de cette room sont gardés : les autres versions ou usages sont ignorés
  roomId: string
  describe: (error: unknown) => DiscoveryProblem
  onChange: (state: DiscoveryState) => void
}

export function createDiscoveryController(deps: Deps) {
  // Ce que l'interface veut, et ce qui tourne : reconcile() les rapproche, un à la fois
  let wanted = false
  let stop: (() => void) | null = null
  // Chaque écoute a sa génération : une liste arrivée d'une écoute arrêtée est ignorée
  let generation = 0
  let state = DISCOVERY_IDLE
  let working: Promise<void> = Promise.resolve()

  const publish = (next: DiscoveryState) => {
    state = next
    deps.onChange(state)
  }

  async function reconcile() {
    if (wanted && !stop) {
      const mine = ++generation
      publish({ rooms: [], running: false, problem: null })
      try {
        // Les listes peuvent arriver avant que start() ne rende la main : on les prend déjà
        const off = await deps.start((rooms) => {
          if (generation === mine && wanted) {
            publish({ ...state, rooms: rooms.filter((r) => r.room === deps.roomId) })
          }
        })
        stop = off
        publish({ ...state, running: true })
      } catch (e) {
        publish({ rooms: [], running: false, problem: deps.describe(e) })
      }
    } else if (!wanted && stop) {
      generation++
      const off = stop
      stop = null
      try {
        off()
      } catch {
        /* déjà arrêtée */
      }
      publish(DISCOVERY_IDLE)
    }
  }

  // Un seul rapprochement à la fois, dans l'ordre des demandes
  const sync = () => {
    working = working.then(reconcile)
  }

  return {
    // Idempotent. Après un échec, rappeler begin() réessaie.
    begin() {
      wanted = true
      sync()
    },
    end() {
      wanted = false
      sync()
    },
    getState: () => state,
  }
}
```

## `apps/chat/src/lan/discovery-controller.test.ts` (nouveau)

```ts
//apps\chat\src\lan\discovery-controller.test.ts
import { describe, expect, it, vi } from 'vitest'
import { createDiscoveryController, DISCOVERY_IDLE, type DiscoveredRoom, type DiscoveryState } from './discovery-controller'

const ROOM = 'salon-1'
const room = (host: string, roomId = ROOM): DiscoveredRoom => ({ host, port: 47800, name: 'Prof', room: roomId })
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// Démarrage natif factice : chaque appel à start() est piloté par le test
function setup() {
  const stops: ReturnType<typeof vi.fn>[] = []
  const starts: { resolve: () => void; reject: (e: unknown) => void; push: (rooms: DiscoveredRoom[]) => void }[] = []
  const states: DiscoveryState[] = []

  const controller = createDiscoveryController({
    roomId: ROOM,
    describe: (e) => ({ code: 'error', message: String(e) }),
    onChange: (s) => states.push(s),
    start: (onRooms) =>
      new Promise((resolve, reject) => {
        const stop = vi.fn()
        stops.push(stop)
        starts.push({ resolve: () => resolve(stop), reject, push: onRooms })
      }),
  })
  return { controller, stops, starts, states, last: () => states[states.length - 1] }
}

describe('recherche des salons', () => {
  it('démarre une seule fois et ne garde que les salons de la room', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    controller.begin()
    await flush()
    expect(starts).toHaveLength(1)
    expect(last()).toEqual({ rooms: [], running: false, problem: null })

    starts[0].resolve()
    await flush()
    expect(last().running).toBe(true)

    starts[0].push([room('10.0.0.1'), room('10.0.0.2', 'autre-room')])
    expect(last().rooms).toEqual([room('10.0.0.1')])
  })

  it('garde une liste arrivée avant que le démarrage ne soit terminé', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    await flush()
    starts[0].push([room('10.0.0.1')])
    starts[0].resolve()
    await flush()
    expect(last()).toEqual({ rooms: [room('10.0.0.1')], running: true, problem: null })
  })

  it('end arrête l\'écoute une fois, vide la liste et ignore les listes tardives', async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    starts[0].resolve()
    await flush()
    starts[0].push([room('10.0.0.1')])

    controller.end()
    controller.end()
    await flush()
    expect(stops[0]).toHaveBeenCalledTimes(1)
    expect(last()).toEqual(DISCOVERY_IDLE)

    starts[0].push([room('10.0.0.9')])
    expect(last()).toEqual(DISCOVERY_IDLE)
  })

  it('commencer, arrêter puis recommencer pendant le démarrage ne coupe pas la nouvelle écoute', async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    controller.end()
    controller.begin()
    starts[0].resolve()
    await flush()

    expect(starts).toHaveLength(1)
    expect(stops[0]).not.toHaveBeenCalled()
    starts[0].push([room('10.0.0.1')])
    expect(last()).toEqual({ rooms: [room('10.0.0.1')], running: true, problem: null })
  })

  it('arrêter pendant le démarrage arrête l\'écoute dès qu\'elle est prête', async () => {
    const { controller, starts, stops, last } = setup()
    controller.begin()
    await flush()
    controller.end()
    starts[0].resolve()
    await flush()
    expect(stops[0]).toHaveBeenCalledTimes(1)
    expect(last()).toEqual(DISCOVERY_IDLE)
  })

  it('un échec est rapporté, et begin réessaie', async () => {
    const { controller, starts, last } = setup()
    controller.begin()
    await flush()
    starts[0].reject({ code: 'DiscoverUnavailable' })
    await flush()
    expect(last()).toMatchObject({ running: false, rooms: [], problem: { code: 'error' } })

    controller.begin()
    await flush()
    expect(starts).toHaveLength(2)
    starts[1].resolve()
    await flush()
    expect(last()).toEqual({ rooms: [], running: true, problem: null })
  })

  it('recommencer après un arrêt complet relance une écoute neuve', async () => {
    const { controller, starts, stops } = setup()
    controller.begin()
    await flush()
    starts[0].resolve()
    await flush()
    controller.end()
    await flush()
    controller.begin()
    await flush()
    expect(starts).toHaveLength(2)
    expect(stops[0]).toHaveBeenCalledTimes(1)
  })
})
```

## `apps/chat/src/native/discovery.ts` (nouveau)

```ts
//apps\chat\src\native\discovery.ts
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { DiscoveredRoom } from '../lan/discovery-controller'

// Écoute native des salons annoncés sur le réseau (balise UDP, voir crates/chat/relay/src/beacon.rs).
// Nom d'événement : identique côté Rust (src-tauri/src/lan.rs).
const EVENT_ROOMS = 'lan-rooms'

// Démarre l'écoute ; rend la fonction qui l'arrête. À chaque changement, la liste COMPLÈTE est
// transmise. Rejette avec `{ code, message }` si l'écoute est impossible (port UDP déjà pris...).
export async function startDiscovery(onRooms: (rooms: DiscoveredRoom[]) => void): Promise<() => void> {
  // Écouteur posé AVANT le démarrage natif : sinon la première liste pourrait se perdre
  const off = await listen<DiscoveredRoom[]>(EVENT_ROOMS, (e) => onRooms(e.payload))
  try {
    await invoke('lan_discover_start')
  } catch (e) {
    off()
    throw e
  }
  return () => {
    off()
    void invoke('lan_discover_stop').catch(() => {})
  }
}
```

## `apps/chat/src/native/host.ts` (complet)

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
  onResync: (cb) => subscribe<null>(EVENT_RESYNC, () => cb()),
  snapshot: async () => {
    await Promise.allSettled([...registrations])
    return invoke<Envelope[]>('lan_host_snapshot')
  },
}

// Nombre d'appareils connectés au relais (l'hôte n'est pas un client). Lecture ponctuelle :
// le relais ne diffuse pas ce nombre.
export const tauriHostPeers = () => invoke<number>('lan_host_peers')
```

## `apps/chat/src/lan/session.ts` (complet)

```ts
//apps\chat\src\lan\session.ts
import { isTauri } from '@tauri-apps/api/core'
import WebSocket from '@tauri-apps/plugin-websocket'
import {
  createLanRoom,
  createLanTransport,
  createLocalHostTransport,
  createTauriWebSocketCtor,
  parseLanAddress,
  type LanRoom,
} from '@attendancy/chat'
import { startDiscovery } from '../native/discovery'
import { tauriHostBridge, tauriHostPeers, tauriHostStart, tauriHub } from '../native/host'
import { ROOM_ID, ROOM_PORT, ROOM_SESSION_ID, ROOM_TOKEN } from './constants'
import { createDiscoveryController, DISCOVERY_IDLE, type DiscoveryState } from './discovery-controller'
import { storeLastAddress, type LanIdentity } from './local-prefs'

// Session LAN de l'app : un store hors React, de la durée de l'application. Quitter la page
// /lan ne ferme rien : le salon continue de recevoir et son journal de se remplir, et le
// relais de l'hôte reste ouvert. Les composants lisent via useLanSession / useRoomState.

export type LanRole = 'host' | 'guest'
export type LanProblem = { code: string; message: string }

export type LanSessionState = {
  // idle : rien d'ouvert ; starting : ouverture en cours ; active : salon ouvert ou rejoint
  phase: 'idle' | 'starting' | 'active'
  role: LanRole | null
  room: LanRoom | null
  problem: LanProblem | null
  // Hôte : où les autres doivent se connecter (la meilleure adresse d'abord) et combien le sont
  hosting: { addresses: string[]; port: number; peers: number | null } | null
  // Invité : adresse rejointe
  target: string | null
  // Un relais ouvert depuis /local occupe le seul relais de l'app
  foreignRelay: boolean
  // Salons trouvés sur le réseau (balise UDP) : seulement quand rien n'est ouvert
  discovery: DiscoveryState
}

const IDLE: LanSessionState = {
  phase: 'idle',
  role: null,
  room: null,
  problem: null,
  hosting: null,
  target: null,
  foreignRelay: false,
  discovery: DISCOVERY_IDLE,
}

// Héberger demande le relais natif, et un appareil mobile ne peut pas le garder ouvert en
// arrière-plan (hors périmètre) : seul « Rejoindre » y est proposé.
export const canHost = isTauri() && !/Android|iPhone|iPad/i.test(navigator.userAgent)

// La recherche automatique passe par la couche native (UDP) : indisponible dans un navigateur
export const canDiscover = isTauri()

// Rafraîchissement du nombre de pairs côté hôte, en millisecondes
const PEERS_REFRESH = 2000

let state: LanSessionState = IDLE
const listeners = new Set<() => void>()

function set(next: Partial<LanSessionState>) {
  state = { ...state, ...next }
  listeners.forEach((cb) => cb())
}

export const subscribeSession = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
export const getSession = () => state

// Erreur de la couche native ({ code, message }) ou exception quelconque
function describeProblem(e: unknown): LanProblem {
  if (e && typeof e === 'object' && 'code' in e) {
    const { code, message } = e as { code: unknown; message?: unknown }
    return { code: String(code), message: typeof message === 'string' ? message : String(code) }
  }
  return { code: 'error', message: e instanceof Error ? e.message : String(e) }
}

// Recherche des salons du réseau : démarrée par la page quand rien n'est ouvert, arrêtée dès
// qu'un salon l'est ou que la page est quittée (aucune écoute en arrière-plan)
const discovery = createDiscoveryController({
  start: startDiscovery,
  roomId: ROOM_ID,
  describe: describeProblem,
  onChange: (next) => set({ discovery: next }),
})

let peersTimer: ReturnType<typeof setInterval> | undefined

function stopWatchingPeers() {
  clearInterval(peersTimer)
  peersTimer = undefined
}

// Le relais ne diffuse pas son nombre de clients : lecture ponctuelle, seulement pendant l'hébergement
function watchPeers() {
  stopWatchingPeers()
  const refresh = () =>
    void tauriHostPeers()
      .then((peers) => {
        if (state.hosting) set({ hosting: { ...state.hosting, peers } })
      })
      .catch(() => {})
  refresh()
  peersTimer = setInterval(refresh, PEERS_REFRESH)
}

async function startHosting(identity: LanIdentity) {
  if (state.phase !== 'idle') return
  if (!canHost) {
    set({ problem: { code: 'desktop_only', message: "Héberger un salon n'est possible que sur l'application de bureau." } })
    return
  }
  set({ phase: 'starting', problem: null })
  try {
    const current = await tauriHub.current()
    if (current && current.sessionId !== ROOM_SESSION_ID) {
      // Le seul relais de l'app est occupé par une séance ouverte depuis /local
      set({ phase: 'idle', foreignRelay: true })
      return
    }
    // Relais du salon déjà ouvert (rechargement de l'interface) : on le reprend sans le relancer,
    // et son annonce réseau continue côté natif
    const info =
      current ??
      (await tauriHostStart({
        token: ROOM_TOKEN,
        sessionId: ROOM_SESSION_ID,
        port: ROOM_PORT,
        hostUserId: identity.id,
        // Les invités trouvent le salon sans saisir d'adresse
        announce: { name: identity.name, room: ROOM_ID },
      }))

    const room = createLanRoom({
      userId: identity.id,
      userName: identity.name,
      roomId: ROOM_ID,
      transport: createLocalHostTransport(tauriHostBridge, { hostUserId: identity.id }),
    })
    room.start()
    set({
      phase: 'active',
      role: 'host',
      room,
      hosting: { addresses: info.addresses ?? [info.host], port: info.port, peers: null },
      foreignRelay: false,
    })
    watchPeers()
  } catch (e) {
    set({ phase: 'idle', problem: describeProblem(e) })
  }
}

function startJoining(identity: LanIdentity, input: string) {
  if (state.phase !== 'idle') return
  const address = parseLanAddress(input, ROOM_PORT)
  if (!address) {
    set({
      problem: {
        code: 'bad_address',
        message: `Adresse invalide. Exemple : 192.168.1.20 ou 192.168.1.20:${ROOM_PORT} (réseau local uniquement).`,
      },
    })
    return
  }
  storeLastAddress(input)

  // Le transport annonce au relais les ids déjà vus : la room existe après lui
  let room: LanRoom | undefined
  const transport = createLanTransport({
    url: address.url,
    token: ROOM_TOKEN,
    userId: identity.id,
    name: identity.name,
    channels: [ROOM_ID],
    known: async () => room?.knownIds() ?? [],
    // Dans l'app Tauri, le client natif ; sinon le WebSocket du navigateur
    WebSocketImpl: isTauri() ? createTauriWebSocketCtor(WebSocket) : undefined,
  })
  room = createLanRoom({ userId: identity.id, userName: identity.name, roomId: ROOM_ID, transport })
  room.start()
  set({ phase: 'active', role: 'guest', room, target: `${address.host}:${address.port}`, problem: null })
}

async function leave() {
  if (state.phase !== 'active') return
  const { role, room } = state
  stopWatchingPeers()
  room?.stop()
  set({ phase: 'idle', role: null, room: null, hosting: null, target: null })
  // Fermer le salon d'un hôte ferme son relais (et donc son annonce) ; quitter en invité ne
  // touche à rien d'autre
  if (role === 'host') await tauriHub.stop().catch(() => {})
}

// À l'ouverture de la page : reprend le relais du salon s'il tourne déjà, ou signale qu'une
// séance /local occupe le relais
async function inspectRelay(identity: LanIdentity) {
  if (!canHost || state.phase !== 'idle') return
  try {
    const current = await tauriHub.current()
    if (!current) return set({ foreignRelay: false })
    if (current.sessionId === ROOM_SESSION_ID) await startHosting(identity)
    else set({ foreignRelay: true })
  } catch {
    /* couche native indisponible */
  }
}

async function closeForeignRelay() {
  await tauriHub.stop().catch(() => {})
  set({ foreignRelay: false })
}

export const lanSession = {
  host: startHosting,
  join: startJoining,
  leave,
  inspect: inspectRelay,
  closeForeignRelay,
  // Recherche des salons : idempotente, sans effet hors de l'app Tauri
  discover: () => {
    if (canDiscover) discovery.begin()
  },
  stopDiscovery: () => discovery.end(),
  send: (text: string) => state.room?.send(text),
  retry: (id: string) => state.room?.retry(id),
}
```

## `apps/chat/src/lan/LanPage.tsx` (complet)

```tsx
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
import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
import { canDiscover, canHost, lanSession, type LanSessionState } from './session'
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
              <p className={cn(typography.xsmall, 'text-foreground/60')}>
                Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
                (réseau privé).
              </p>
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
```

## Mutations à faire toi-même

Les sept premières ont été essayées ici et font bien échouer le test indiqué. La dernière n'a pas été essayée.

| Casse volontaire | Test qui doit échouer |
|---|---|
| Retirer `.filter(\|c\| !c.is_control())` dans `clean_name` | `le_nom_est_nettoye_et_borne…` |
| Retirer `\|\| b.port == 0` dans `decode` | `refuse_ce_qui_n_est_pas_une_balise_valide` |
| Remplacer `self.rooms.len() >= MAX_ROOMS` par `false` | `table_bornee` |
| Remplacer le `retain` d'`expire` par `retain(\|_, _\| true)` | `table_expiration…`, `l_invite_voit_le_salon_puis_le_perd…` |
| Accepter le masque /32 dans `broadcast_of` | `diffusion_du_sous_reseau`, `une_interface_sans_diffusion…` |
| Remplacer `if !accept(*from.ip())` par `if false` | `source_refusee_et_datagrammes_invalides_ignores` |
| Retirer la garde `generation === mine && wanted` (contrôleur) | « commencer, arrêter puis recommencer… » ou « end arrête l'écoute… » |
| Remplacer `working = working.then(reconcile)` par `void reconcile()` (contrôleur) | trois tests |

## À vérifier à la main

Seul un essai sur du matériel tranche ces points :
- **Windows → téléphone, même Wi-Fi** : « Ouvrir le salon » sur Windows, puis la page `/lan` sur Android. Le salon apparaît en moins de 3 s sous « Salons trouvés », et « Rejoindre » connecte sans rien saisir.
- **Pare-feu** : au premier « Ouvrir le salon », Windows peut redemander l'autorisation pour l'UDP. Sans elle, les balises ne partent pas et l'invité ne voit rien.
- **Fermeture** : « Fermer le salon » côté hôte fait disparaître le salon de la liste de l'invité en 6 s au plus.
- **Partage de connexion** : activer le point d'accès Windows en cours de séance. L'invité connecté à ce point d'accès voit le salon sans que l'hôte ait rien relancé.
- **Réception sur Android** : si rien n'apparaît alors que l'hôte tourne, c'est la réception des diffusions UDP. Android peut les filtrer sans un verrou multicast, que je n'ai pas implémenté (il demande du code natif Kotlin). La saisie manuelle reste le repli. Dis-moi ce que tu observes avant que je m'engage dans ce code.
- **Réseau qui isole les appareils** : la liste reste vide et le message invite à saisir l'adresse. La saisie manuelle échouera aussi sur un tel réseau : c'est alors le réseau qui bloque tout le LAN.
- **Deux fenêtres sur le même PC** : la seconde affiche « L'écoute des salons du réseau est indisponible » (le port UDP est déjà pris), pas une panne.

## Limites assumées

- Un hôte annonce sur les réseaux choisis par `pick_addresses` (points d'accès et réseaux locaux, sinon link-local, sinon virtuels). Un invité sur un réseau écarté ne le voit pas.
- La liste ne montre que le nom et l'adresse : pas de nombre de participants.
- Hors de l'app Tauri (Vite seul), la liste automatique est absente et seule la saisie manuelle fonctionne.