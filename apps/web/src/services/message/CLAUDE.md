<!-- apps/web/src/services/message/CLAUDE.md -->

# Service `message`

## Rôle

Possède le modèle `Message` : envoi idempotent, messages relayés par un pont LAN, lecture du chat
et lecture incrémentale du pont. Un message appartient à un canal (`channel-member` possède
l'appartenance) et à un auteur.

## Fichiers

| Fichier | Responsabilité |
| --- | --- |
| `policy.ts` | Règles PURES : refus (`MESSAGE.ERRORS`), R1 parent, R2 rejeu, R3 date déclarée, R4 lecture du pont |
| `validation.ts` | Schémas Valibot : envoi, message relayé (+ lot), lecture du pont, édition, lectures du chat |
| `constants.ts` | Pages du chat ; constantes du pont (`BRIDGE_*`, durées en millisecondes), sujet et événement du signal |
| `signal.ts` | Signal Realtime après création d'un message, sans contenu ; helper serveur, pas une action |
| `actions/message.queries.ts` | `getMessagesAction`, `getOlderMessagesAction` (chat) |
| `actions/message.mutations.ts` | Envoi, édition, suppression |
| `actions/message.relayed.ts` | `createRelayedMessagesAction` : messages d'un autre auteur, remontés par un pont |
| `actions/message.bridge.ts` | `getBridgeMessagesAction` : messages reçus, descendus par un pont vers le LAN |
| `database/message.signature.ts` | Vérification Ed25519 contre les clés non révoquées de l'auteur |
| `database/message.bridge.ts` | Lecture par ordre d'arrivée (`updatedAt`), signature rendue en base64 |

## Invariants

- Le serveur est la vérité ; le LAN reste du « au mieux ». Un message garde son id (anti-doublons)
  et son auteur d'origine : le pont n'est jamais une identité d'auteur.
- `createdAt` est déclarée par l'auteur (R3) et ne sert jamais de curseur de synchronisation.
  `updatedAt` est posée EXPLICITEMENT à l'insertion par `createMessage` et `createRelayedMessage` :
  le pont en dépend (R4). Toute nouvelle voie d'insertion doit faire de même.
- La lecture du pont recule de `BRIDGE_OVERLAP` et borne `createdAt` à 7 jours avant le curseur
  (index `[channelId, createdAt]`). Les doublons sont écartés par id, côté pont puis côté relais.
- Un message sans auteur (`userId` null) ou supprimé ne descend jamais.
- Signature : un message relayé est refusé sans signature valide de son auteur ; un rejeu d'un
  message déjà enregistré passe toujours.
- Chaque action vérifie l'appartenance au canal de la session ; `orgId` vient de la session.
- Le signal du pont est émis après création réelle uniquement, une fois par canal distinct, sur
  `bridge:<orgId>`. Il ne transporte que `{ channelId, by }` ; la lecture par curseur reste la source
  de vérité et le cycle de sécurité rattrape tout signal manqué.

## Points d'extension

- ⚠ `MESSAGE.SIGNATURE_REQUIRED` : passer à `true` quand tous les clients signent.
- ⚠ Propagation des modifications et suppressions au LAN : hors périmètre du pont (messages seulement).
- ⚠ Le sujet Realtime `bridge:<orgId>` est public et ne transporte aucun contenu ; son durcissement
  est un chantier de sécurité distinct.
