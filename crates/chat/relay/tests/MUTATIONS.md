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

---

## 6. `src/addr.rs` (iOS — Brique 3 : classification des interfaces)

Tests unitaires dans `src/addr.rs` (`addr::tests`).

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| F1 | `src/addr.rs` | Retirer `is_unreachable_interface(&i.name) \|\|` dans `pick_addresses` (le cellulaire et le pair-à-pair redeviennent publiables) | `addr::tests::ios_cellulaire_et_interfaces_pair_a_pair_ecartes`, `addr::tests::cellulaire_seul_ne_donne_aucune_adresse` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::cellulaire_seul_ne_donne_aucune_adresse` |
| F2 | `src/addr.rs` | Retirer `\|\| (is_hotspot_interface(&i.name) && !i.ip.is_link_local())` dans `pick_addresses` | `addr::tests::ios_point_d_acces_reconnu_par_son_interface` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::ios_point_d_acces_reconnu` |
| F3 | `src/addr.rs` | Retirer `&& !i.ip.is_link_local()` dans `pick_addresses` (un `bridge100` en link-local devient un point d'accès) | `addr::tests::bridge100_en_link_local_n_est_pas_un_point_d_acces` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::bridge100_en_link_local` |
| F4 | `src/addr.rs` | Retirer `"ipsec"` de la liste des préfixes de `is_virtual` | `addr::tests::vpn_ios_ecarte_si_un_vrai_reseau_existe` | `cargo test --manifest-path crates/chat/relay/Cargo.toml --lib addr::tests::vpn_ios_ecarte` |
