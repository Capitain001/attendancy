J'ai relu le code. Voici les écarts avec la passation, puis le plan amendé. Aucun code n'est écrit.

Écarts constatés [LU]
Le test C existe déjà. Il est dans apps/web/src/services/message/__tests__/message-signature.unit.test.ts, pas sous le nom prévu. Il couvre :
signature valide, deuxième clé, mauvais auteur, autre clé privée, clé inconnue, createdAt absent ;
non signé avec SIGNATURE_REQUIRED=false ;
le schéma base64 ;
le cas D : rejeu accepté après révocation, nouveau message refusé, signature stockée, avec Prisma mocké.

Donc D n'est plus à reporter, et apps/web a bien ce type de test. Il manque seulement dans C : l'altération du contenu, du parent ou de la date, la clé mal formée, et SIGNATURE_REQUIRED=true.

A et B n'existent pas dans packages/chat/tests. outbox.retry accepte déjà sig (Pick<OutboxItem, 'parentId' | 'sig'>), donc B est faisable tel quel. Le moteur et lan-room appliquent trim() avant de signer, ce qui est cohérent avec le v.trim() du serveur.
Le trou NOT_MEMBER est confirmé.
isChannelMember n'est appelé que dans actions/message.queries.ts (lignes 27 et 48), jamais dans createMessageAction ni createMessage.
Je n'ai trouvé aucune politique RLS sur message dans supabase/.
message n'a qu'une clé étrangère vers Channel.
Dans ce que j'ai lu, rien ne vérifie non plus que channelId appartient à l'orgId de la session. Ce trou existe indépendamment du pont.
Écarts de l'esquisse avec le code :
findOwn prend { id, userId, channelId } et ignore parentId.
Le conflit d'id utilise ERRORS.UNIQUE.ID dans createMessage, alors que policy.ts définit déjà ID_TAKEN.
checkSignature retourne un MessageRefusal, donc l'option required s'y greffe sans autre changement.
Doublon à clarifier : apps/web/src/services/chat/ (actions, database, validation, types) coexiste avec services/message/. Je pars du principe que message/ est la version vivante, car c'est là que vit la signature.
Plan (amendements à la passation)

Lot 1 : tests

Créer A (packages/chat/tests/signature.test.ts) et B (packages/chat/tests/engine.sign.test.ts).
C : compléter le fichier existant avec les trois cas manquants, au lieu d'en créer un nouveau.
D : retiré, déjà couvert.

Lot 2 : ingestion serveur des messages relayés

Action séparée dans actions/message.relayed.ts (nouveau fichier), pour garder visible que le contrat « auteur = session » de createMessageAction n'est pas touché. Elle reprend les quatre propriétés validées.
checkSignature reçoit l'option { required }.
Les refus passent par MESSAGE.ERRORS (conflit d'id : ID_TAKEN).
findOwn est étendu au parent, ou la comparaison se fait via isReplay (R2).
La ligne Prisma est construite champ par champ, pour que authorId et uploaderId n'y arrivent jamais.
Dans un lot, l'ordre est conservé, et un parent absent revient en PARENT_MISSING (rejouable).
Correction du trou NOT_MEMBER / org dans createMessage : une vérification de l'appartenance de la session, après le test de rejeu. Je la mets dans ce lot comme modification séparée, car c'est un vrai trou et la même fonction sert au pont. Dis-moi si tu préfères la sortir.

Ensuite : étape 2 (relais), étape 4 (descente), étape 5 (gestion du pont), chacune avec son plan avant le code.

Je livre le lot 1 en un seul envoi dès ton accord. Valides-tu ce périmètre, avec D retiré et le lot 2 en action séparée ?

Points à connaître avant de lancer :

A et B : ils ne reposent que sur packages/chat/src (signature, engine, outbox, store) et suivent le style de engine.push.test.ts. Aucune clé réelle n'est utilisée. B remplace le signeur par un faux qui renvoie le payload décodé, ce qui permet de lire dans la signature l'auteur, le parent et la date effectivement signés.
C : j'ai ajouté
le tableau d'altérations (contenu, parent modifié ou retiré, date à une milliseconde près, id, canal) et un témoin intact ;
un parent absent traité comme un parent null ;
les clés ou signatures mal formées, sans exception ;
le bloc SIGNATURE_REQUIRED = true, y compris le rejeu d'un message non signé déjà enregistré, qui reste accepté.
Interrupteur : MESSAGE est figé par as const côté types seulement. Un cast permet de basculer SIGNATURE_REQUIRED, et afterEach le remet à false.
Fichier modifié : c'est le seul fichier existant touché. Ajoutez les deux nouveaux et remplacez celui-là.

Dis-moi quand les trois passent (ou ce qui casse), et je te donne le plan détaillé du lot 2 pour validation avant tout code.

Les trois fichiers passent, le lot 1 est clos. Voici le plan détaillé du lot 2 pour validation. Aucun code n'est écrit.

Constats de lecture qui changent l'esquisse
isChannelMember filtre déjà sur channel.orgId et deletedAt: null. Le contrôle d'appartenance couvre donc aussi le cas d'un canal d'une autre organisation.
getMessageById et isReplay (R2) existent dans le code, mais personne ne les appelle. L'ingestion relayée peut les utiliser tels quels pour distinguer un rejeu d'un conflit d'id, y compris sur le parent. findOwn reste inchangé et createMessage n'est pas touché sur ce point.
ID_TAKEN est déjà défini dans policy.ts et sert au conflit d'id de l'ingestion relayée.
Une nouvelle action doit être déclarée dans apps/web/src/lib/rpc/actions.ts (import et liste d'export). Le fichier généré de packages/rpc se régénère avec bun --filter @attendancy/rpc gen, que tu lances.
Amendements au plan validé

A. Correction du trou dans createMessage

Ajouter isChannelMember sur l'utilisateur de la session, en premier, avant le parent et la signature.
Le refus passe par refuse('NOT_MEMBER'). Un rejeu d'un message déjà enregistré reste accepté, comme pour la révocation.
Le code NOT_MEMBER est FORBIDDEN, donc non rejoué : un message vers un canal quitté passe en échec dans l'outbox.
Conséquence sur les tests : le fichier existant ne mocke pas @/services/channel-member/server, donc ses tests createMessage casseraient. Je le mets à jour (mock à true par défaut) et j'ajoute deux cas : refus si non-membre, rejeu accepté si non-membre.

B. checkSignature

Ajout du paramètre { required } : required || MESSAGE.SIGNATURE_REQUIRED donne SIGNATURE_MISSING. Le reste ne change pas.

C. Validation (validation.ts)

relayedMessageSchema : même forme que createMessageSchema, avec authorId (uuid) en plus et signature obligatoire. Mêmes bornes de contenu, de date et de signature.
Le lot est borné à 100 éléments, mais chaque message est validé séparément dans l'action. Un message mal formé donne son propre résultat d'erreur et ne bloque pas les 99 autres. C'est un changement par rapport à l'esquisse, qui rejetait tout le lot.

D. Base de données (database/message.relayed.ts, nouveau)

Ordre des contrôles : auteur membre, envoyeur membre, parent (checkParent), signature avec required: true sur les clés de l'auteur, puis insertion.
Les refus passent par le même refuse que createMessage : un rejeu légitime passe avant tout refus. Il est reconnu via getMessageById et isReplay, avec createdAt ajouté à son select.
L'insertion est un createMany avec skipDuplicates, sur une ligne construite champ par champ : authorId devient userId, et uploaderId n'atteint jamais Prisma.
Si l'insertion ne crée rien : rejeu identique, alors created: false avec la date d'origine. Sinon ID_TAKEN.
La signature est vérifiée sur la date déclarée par l'enveloppe, avant le plafonnement R3. Limite connue : un message de plus de 7 jours est daté de sa synchronisation.

E. Action (actions/message.relayed.ts, nouveau fichier)

createRelayedMessagesAction(lot) : l'envoyeur et orgId viennent de authAccess(), jamais de l'entrée. Les messages sont traités dans l'ordre, pour qu'un parent du même lot soit inséré avant sa réponse.
Réponse : { data: Array<{ id, data } | { id, error, code }> }. Un lot trop grand ou une entrée qui n'est pas un tableau est refusé en bloc.
Elle est exportée via actions/index.ts et déclarée dans lib/rpc/actions.ts. createMessageAction reste intact.

F. Tests (nouveau fichier __tests__/message-relayed.unit.test.ts, vraies clés Ed25519)

Message de A relayé par H : accepté et enregistré sous A.
Signature faite par H pour A : refusée.
Signature absente : refusée même avec SIGNATURE_REQUIRED=false.
Auteur non membre, envoyeur non membre : refusés.
Rejeu identique : created: false. Même id avec un autre auteur, canal ou parent : ID_TAKEN.
Rejeu accepté après révocation de l'appareil.
Lot mixte : un refus n'arrête pas les autres, et l'ordre parent puis réponse est respecté.
Lot de plus de 100 messages : refusé.
Aucun authorId ni uploaderId n'atteint createMany.

Si tu valides, je livre A à F en un seul envoi, fichiers complets.

Le lot 2 est livré en un seul envoi : 12 fichiers complets, dont 3 nouveaux. Je n'ai lancé aucun test ni build.

Avant de lancer, régénère le client RPC : bun --filter @attendancy/rpc gen (fait aussi par dev et build). Il faut aussi relancer message-signature.unit.test.ts, car le fichier de test existant a dû être mis à jour (mock d'appartenance).

Points à connaître :

Fichiers touchés : validation.ts, message.signature.ts, message.queries.ts (createdAt ajouté au select de getMessageById), message.mutations.ts, les deux index.ts, lib/rpc/actions.ts, message-signature.unit.test.ts. Nouveaux : database/message.relayed.ts, actions/message.relayed.ts, __tests__/message-relayed.unit.test.ts.
policy.ts et actions/message.mutations.ts : inchangés. NOT_MEMBER et ID_TAKEN existaient déjà.
Validation : j'ai factorisé le contenu, la date et la signature en champs partagés, pour que les deux schémas aient exactement les mêmes bornes. Le comportement de createMessageSchema ne change pas. J'ai aussi corrigé le chemin en en-tête du fichier (chat devenu message).
Optimisation : si l'envoyeur est l'auteur (un pont qui relaie ses propres messages), le contrôle d'appartenance n'est fait qu'une fois.
Les tests vérifient :
l'auteur et l'envoyeur membres, l'appartenance dans l'organisation de la session de l'envoyeur ;
le rejeu après révocation et après départ du canal ;
les trois conflits d'id ;
la date de plus de 7 jours ;
le lot mixte et l'ordre parent puis réponse.

Dis-moi ce qui casse à l'exécution. Ensuite vient l'étape 2 (relais Rust), pour laquelle je te propose d'abord un plan.

Je termine la lecture du relais Rust (hub.rs, host.rs, couches Tauri et TypeScript) pour te proposer le plan de l'étape 2. J'enregistre d'abord que le lot 2 passe.

Le lot 2 est clos. Voici le plan de l'étape 2 (relais), sans code, en amendements à la passation.

Ce que montre la lecture [LU]
Montée (LAN vers serveur) : le relais ne change pas. HubHandle::subscribe donne déjà à l'hôte les messages des pairs avec leur authorId d'origine (déclaré au hello) et leur sig. Le relais ne lit pas sig. L'identité du pont n'est donc jamais confondue avec celle de l'auteur : l'hôte H n'est pas un client et ne signe rien.
Descente (serveur vers LAN) : un trou. Le seul point d'entrée de l'hôte est post_as_host, qui refuse tout message dont author_id n'est pas l'hôte (author_mismatch). Un message d'un auteur B venu d'un autre réseau ne peut donc pas être injecté dans le salon LAN.
Filtre members du relais : il liste les utilisateurs du LAN. Un auteur relayé d'un autre réseau n'y figure pas, donc exiger sa présence rendrait l'injection impossible.
Chaîne d'exposition de post_as_host :
Couche	Fichier	Fonction actuelle
hub	hub.rs	post_as_host
service	host.rs	HostService::post
commande Tauri	apps/chat/src-tauri/src/lan.rs	lan_host_post
TypeScript	packages/chat/src/local-host-transport.ts	bridge.post
Amendements au plan

1. Nouvelle entrée du hub : HubHandle::post_relayed(env) (hub.rs)

Elle est réservée à l'appelant en processus, car aucun client réseau ne peut l'atteindre.
Contrôles : forme (check_shape), contenu (check_content), canal connu quand members est défini (not_member). L'auteur n'est pas comparé à members, ni à l'hôte ni à un hello.
Nouveau refus bad_author : un author_id vide ou de plus de 64 caractères. Aujourd'hui personne ne le borne, car les deux autres chemins le comparent à une identité déjà bornée.
Ok(true) / Ok(false) (doublon) comme post_as_host.

2. Une nouvelle origine, Origin::Bridge

Le message est gardé dans le backlog (les nouveaux venus le reçoivent au welcome) et rediffusé à tous les clients du canal.
Il n'est pas émis sur events. Sinon le pont remonterait au serveur ce qu'il vient de descendre : boucle et trafic inutile.
author_id == host_user_id est accepté en descente : c'est un autre appareil de l'hôte, ou l'écho d'un message déjà connu, que la déduplication par id ignore. Dis-moi si tu préfères le refuser.
Aucun débit par client sur ce chemin, comme post_as_host. Le lot reste borné par la couche pont, côté étape 4.

3. Exposition

HostService::post_relayed et HostError::Rejected (déjà en place) pour le nouveau refus.
Commande Tauri lan_host_post_relayed. Elle est enregistrée dans lib.rs et déclarée dans les permissions Tauri si le projet les liste pour les commandes.
Côté TypeScript, LocalHostBridge reçoit un postRelayed(env). Le moteur reste générique : l'appel ne fait qu'insérer. L'usage (quand descendre quoi) est l'étape 4.

4. Tests (Rust) et mutations

Un message d'un auteur tiers est accepté et diffusé aux clients du canal.
Il n'arrive pas sur subscribe.
Doublon : Ok(false) et rien n'est rediffusé.
Canal hors members : not_member.
author_id vide ou trop long : bad_author.
Forme et contenu invalides : refusés comme pour l'hôte.
Un nouveau client reçoit le message dans son welcome.
Un client réseau qui envoie un Msg d'un auteur différent de son hello reste refusé (author_mismatch) : la nouvelle entrée n'a pas affaibli l'ancienne.
Une ligne par ajout dans tests/MUTATIONS.md, à la suite du catalogue.

5. Hors périmètre de l'étape 2 : la récupération depuis le serveur, le suivi des ids connus, le rythme de 10 s et la gestion du pont (étapes 4 et 5), ainsi que la sécurité renforcée (jeton, chiffrement, credential), qui reste un chantier distinct.

Décisions à confirmer
Les messages descendus ne sont pas émis sur events (c'est mon choix, pour éviter la boucle).
author_id == host_user_id est accepté en descente, dédupliqué par id.

Si tu valides, je lis le reste de la chaîne (lib.rs, local-host-transport.ts, le fichier natif de l'hôte côté apps/chat/src/lan) et je livre en un seul envoi, fichiers complets.

L'étape 2 est livrée en un seul envoi : 7 fichiers complets, dont 1 nouveau (tests/relayed.rs). Je n'ai lancé aucun build ni test.

Écarts avec le plan :

TypeScript : HostBridge reste inchangé, car ses faux de tests deviendraient invalides si on y ajoutait une méthode obligatoire. postRelayed est exposé par un type séparé, HostRelayedBridge, dans apps/chat/src/native/host.ts.
Tauri : aucune permission à déclarer. build.rs n'a pas de manifeste d'application, donc les commandes de l'app sont autorisées par défaut.

Ce qui a changé par rapport à l'existant :

hub.rs : post_relayed, check_author, et Origin::Bridge (diffusé aux clients, jamais émis sur subscribe). Le reste du fichier est repris tel quel, les commentaires de subscribe et de Origin ont été mis à jour.
host.rs : HostService::post_relayed, et la doc de Rejected et de subscribe complétée.
Test d'E6 : il vérifie que l'ancien garde-fou author_mismatch du chemin réseau est intact. Un test existant le couvre peut-être déjà, je n'ai pas relu les 900 lignes de hub_integration_test.rs.
Tests Rust : lance-les avec cargo test --manifest-path crates/chat/relay/Cargo.toml --test relayed. Je n'ai pas compilé le crate apps/chat/src-tauri.

Dis-moi ce qui casse à l'exécution. Ensuite vient l'étape 4 (descente depuis le serveur et redistribution au LAN), pour laquelle je te propose d'abord un plan.