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
