Passation – Attendancy Chat LAN (pont entre réseaux)
État au 6 décembre 2026. Le dépôt GitHub est connecté à cette nouvelle session : lire uniquement les fichiers ciblés par la brique en cours, ne pas relire tout le dépôt ni redemander les fichiers. Légende : [LU] vu dans le code, [RAPPORTÉ] dit par l'utilisateur ou son IA interne (non vérifié), [ACTÉ] décidé, [SUPPOSÉ] hypothèse.

github : https://github.com/Capitain001/attendancy/tree/main 

1. Objectif
Permettre à des appareils de réseaux LAN distincts de communiquer : un appareil connecté au LAN et à Internet sert de pont entre son réseau local et le serveur central. Le serveur central est le point de rencontre et la vérité ; le LAN reste du « au mieux » et doit fonctionner seul. Les messages gardent leur UUID (anti-doublons) et leur auteur d'origine : le pont n'est jamais une identité d'auteur.
Périmètre : canaux de classe, salons, DM, synchronisation par lots (environ toutes les 10 s), historique initial d'environ 50 messages par canal, messages seulement (ni présence ni saisie), compteur de volume, arrêt du pont si Internet est désactivé. Hors périmètre : relais public de salon, fédération directe entre relais, WebRTC, VPN, Wi-Fi Direct/Nearby/BLE, chiffrement de bout en bout, connexion mobile comme transport direct du pont.

2. Méthode de travail (préférences de l'utilisateur, Auguste)
- Travailler en français. Présenter un plan (amendements seulement quand il s'agit de valider) et attendre la validation AVANT tout code.
- Livrer en un seul message, sans série de questions ; une décision prise, enchaîner.
- Fichier modifié = fichier complet (jamais de diff +/-, jamais d'avant/après). Garder tous les commentaires existants et nouveaux.
- Première ligne de chaque bloc de code : le chemin, au format //dossier/fichier.ext.
- Pas d'unité dans les noms de variables ou props (pas de Ms) : l'unité se documente dans les types ou en tête de module.
- Schéma Prisma seul modifié : envoyer juste le code dans la réponse, pas de fichier.
- Le moteur LAN reste générique, sans notion métier. Éviter les changements hors périmètre.
- Ne lancer aucun build ni test sans confirmation : l'utilisateur exécute les commandes sous Windows.
- Pour chaque ajout au relais Rust : un test et une ligne dans MUTATIONS.md.
- Pas de code côté client évitable (pas de « use client » superflu) ; pas de mapping serveur inutile (forme Prisma brute, Pick côté UI).

3. Décisions actées [ACTÉ]
- Relais embarqué en bibliothèque Rust, client WebSocket côté Rust ; l'hôte n'est jamais client de son propre relais (identité réservée) : il utilise post_as_host, subscribe, snapshot.
- Découverte UDP sur le port 47801 (beacon.rs), salon /lan sur le port 47800, balise sans jeton.
- Signatures : Ed25519, une paire par appareil. Octets signés : tableau JSON à ordre fixe [étiquette attendancy-msg-v1, v, id, channelId, authorId, content, parentId|null, createdAt] en UTF-8 (authorName et sig exclus). Le relais ne lit pas sig ; seule la vérification serveur compte.
- Message.signature (Bytes) = signature Ed25519 de l'auteur pour tout message signé (le commentaire du schéma est corrigé). Ce n'est PAS le marqueur « relayé hors ligne » du pont.
- Message sans signature accepté pour l'instant ; interrupteur MESSAGE.SIGNATURE_REQUIRED (false par défaut) pour le refuser plus tard.
- Vérification serveur contre toutes les publicKey non révoquées de l'auteur (l'enveloppe ne porte pas de deviceId).
- Rejeu d'un message déjà enregistré : toujours accepté, même si l'appareil est révoqué depuis.
- Pas de rétrocompatibilité implicite : contrats stricts de bout en bout ; l'enregistrement hors login() n'est pas retenu comme filet de rétrocompatibilité pour les anciens utilisateurs.
- Messages descendus via le pont (Origin::Bridge) : diffusés au LAN et gardés dans le backlog, jamais émis sur events/subscribe pour éviter les boucles ; author_id == host_user_id accepté en descente et dédupliqué par id.
- Sécurité renforcée = chantier distinct (jeton aléatoire par séance, chiffrement de la charge utile car ws:// est en clair, credential, plages 100.64.0.0/10). Ne pas mélanger avec le pont.

4. État d'avancement
Chat LAN et Android [RAPPORTÉ]
Briques 1 à 7 faites : relais Rust, CLI, hôte Node, lan-transport, moteur, inbox avec traces, ChatSyncProvider, HostService, addr.rs, beacon.rs, commandes Tauri lan_*, adaptateur WebSocket Tauri, transport local de l'hôte, Android 7 et 15 validés, APK et AAB signés. Google Play hors périmètre.

Étape 1 du pont : signature côté auteur [livré, câblage rapporté]
- packages/chat/src/signature.ts, types.ts, outbox.ts, engine.ts, lan-room.ts, index.ts ; clé privée dans packages/auth/src/device/signing-key.ts ; apps/web et /lan volontairement non signés.

Étape 3 du pont : ingestion serveur et vérification [appliqué et vérifié]
- validation.ts, policy.ts, database/message.signature.ts, device.queries.ts / device.mutations.ts, database/message.mutations.ts, ChatSyncProvider.tsx.

Lot 1 & Lot 2 de tests + ingestion relayée serveur [livré, passage signalé]
- isChannelMember dans createMessage, checkSignature({ required }), relayedMessageSchema / relayedBatchSchema, database/message.relayed.ts, actions/message.relayed.ts, tests unitaires associés.

Étape 2 du pont : Relais Rust descente (Origin::Bridge) [livré, exécution à confirmer]
- hub.rs (post_relayed, check_author, Origin::Bridge), host.rs, lan.rs, lib.rs, native/host.ts, tests/relayed.rs, MUTATIONS.md.

Étape 4 — Synchronisation descendante du pont [fait]
- Requête serveur dédiée sans use cache sur curseur updatedAt (chevauchement BRIDGE_OVERLAP = 30_000 / 30 s, filtre createdAt >= since − 8 jours, horloge serveur, historique initial des 50 derniers messages par createdAt, pagination enchaînée bornée), contrôleur générique packages/chat/src/bridge-down.ts et câblage apps/chat/src/lan/bridge.ts + bridge-map.ts.

Étape 5 — Gestion du pont, compteur de volume et montée LAN → serveur [fait]
- Montée : packages/chat/src/bridge-up.ts (écoute LAN, file mémoire bornée avec dédup par id et éviction du plus ancien, lots <= 100 toutes les ~10 s, non signés sautés et comptés, classification des refus : succès / ID_TAKEN = fait, SIGNATURE_KEY_UNKNOWN / NOT_FOUND / échec lot = réessai avec délai croissant, autres refus = abandon définitif et compté).
- Volume : packages/chat/src/volume.ts (octets UTF-8 de l'enveloppe sérialisée, montée et descente, sur la session du pont) ajouté aux événements de cycle existants.
- Contrôle : apps/chat/src/lan/bridge.ts, bridge-map.ts, store d'état hors React, interrupteur manuel à côté d'InternetSwitch (local-prefs.ts, actif par défaut), arrêt/reprise automatiques sur coupure Internet, tests unitaires et ligne dans apps/chat/src/lan/MUTATIONS.md.

Étape 6 — Déclenchement événementiel montée et descente du pont [implémenté et validé en tests exécutés ; validation manuelle inter-LAN restante]
- Montée groupée (~1,5 s) avec marqueur « nouveau message » sans écraser le backoff ; émission du signal wake sur bridge:<orgId> via client Supabase stateless + after() dans les actions serveur message ; contrôleur bridge-down.ts avec wake(channelId), plancher de regroupement, lecture en vol et filet adaptatif (45 s connecté / 10 s repli) ; module de signal Tauri lié à Internet et au pont ; tests unitaires, CLAUDE.md et MUTATIONS.md mis à jour.
- Reste à faire uniquement : vérification manuelle d'un échange réel entre deux LAN (latence cible ~3 à 4 s).

5. Fichiers ciblés (ne lire que le périmètre de la brique active)
- Périmètre actuel de validation manuelle : échange réel entre deux LAN avec pont actif (aucune lecture de code requise sauf si un ajustement est constaté lors du test réel).
- Rappel catalogue repo : packages/chat/src/*, crates/chat/relay/src/*, apps/chat/src-tauri/src/*, apps/chat/src/lan/*, apps/chat/src/native/host.ts, apps/web/src/services/message/*, apps/web/prisma/schemas/communication.prisma.

6. Points ouverts et dettes
1. Rotation de clé inexistante : si le stockage client est vidé, une nouvelle clé est générée, le serveur garde l'ancienne (publicKeyMismatch) et tous les messages sont refusés (SIGNATURE_INVALID). À traiter avant un vrai déploiement.
2. Révocation : un message signé avant la révocation d'un appareil mais synchronisé après est refusé. À connaître pour le pont.
3. Clé privée en localStorage : lisible par un script de l'origine ; stockage natif sécurisé à prévoir.
4. Clé unique par appareil, sans userId (provisoire) ; les messages /lan ne sont pas signés et ne passent pas par le pont.
5. Doublon à clarifier : coexistence de apps/web/src/services/chat/ et apps/web/src/services/message/ (message/ est la version vivante).
6. Limite R3 en hors ligne prolongé : un message de plus de 7 jours dans un LAN isolé est daté de sa synchronisation côté serveur.
7. Sécurité Realtime : sujets publics actuellement (sans private: true ni RLS sur realtime.messages) ; à durcir avec le chantier sécurité.
8. Évolutions ultérieures : iOS (hôte et invité natifs, Mac requis, autorisation réseau local dans Info.plist), permission réseau local Android 17 (targetSdk 37), vocabulaire neutre dans le code (retirer « élève » et « enseignant »), queryPersister hors ligne.