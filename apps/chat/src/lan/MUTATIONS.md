# Catalogue des tests par mutation (`apps/chat/src/lan`)

Ce document recense les mutations (casses volontaires) permettant de vérifier que chaque garde-fou de la découverte LAN (`discovery-controller.ts`) fait bien échouer un test précis.

> **Règle :** appliquer **une seule** mutation à la fois, lancer la commande associée (qui **doit échouer** avec un code de sortie non nul), puis annuler immédiatement la modification avant de passer à la suivante.

> Les sections 2 à 4 couvrent le pont LAN (descente, étape 4) : leurs fichiers sont hors de ce dossier, les chemins sont donnés en entier.

---

## 1. `discovery-controller.ts` (Étape 4 — Contrôleur de découverte UDP)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| L1 | `discovery-controller.ts` | Retirer la garde `if (generation === mine && wanted)` dans le callback de `deps.start` | `commencer, arrêter puis recommencer…` ou `end arrête l'écoute…` | `bun x vitest run apps/chat/src/lan/__tests__/discovery-controller.test.ts` |
| L2 | `discovery-controller.ts` | Remplacer `working = working.then(reconcile)` par `void reconcile()` dans `sync` | `commencer, arrêter puis recommencer…`, `arrêter pendant le démarrage…`, `recommencer après un arrêt complet…` | `bun x vitest run apps/chat/src/lan/__tests__/discovery-controller.test.ts` |

---

## 2. `packages/chat/src/bridge-down.ts` (Pont — descente : moteur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| B1 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, déplacer `cursors.set(channelId, next)` avant la boucle `for (const env of items)` | `un refus inconnu garde le curseur du canal et laisse les autres canaux avancer` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B2 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, remplacer `SKIPPED.has(reason)` par `true` | `un refus inconnu garde le curseur du canal et laisse les autres canaux avancer` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B3 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer `parked.add(channelId)` du cas `outcome.error === 'not_member'` | `un canal refusé par le serveur (not_member) n'est plus demandé` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B4 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer le bloc `if (reason === 'NotRunning')` | `relais fermé (NotRunning) : le pont s'arrête` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B5 | `packages/chat/src/bridge-down.ts` | Dans `read`, remplacer `chain < maxChain` par `true` | `page pleine : relit tout de suite, dans la limite de maxChain` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B6 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `failures += 1` | `échec de lecture : recul, puis reprise au rythme normal` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B7 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `if (!internet.enabled()) return null` | `Internet coupé : aucune lecture ; rétabli : lecture immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B8 | `packages/chat/src/bridge-down.ts` | Dans `ingest`, retirer `if (mine !== generation) return 'stop'` situé juste après `await post(env)` | `stop pendant une lecture en vol : rien n'est inséré ensuite` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B9 | `packages/chat/src/bridge-down.ts` | Dans `start`, retirer `cursors.clear()` | `un nouveau start repart de l'historique initial` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |

---

## 3. `bridge-map.ts` (Pont — descente : traduction de la réponse serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| M1 | `bridge-map.ts` | Retirer `if (!row.userId) return null` dans `toEnvelope` | `ignore un message sans auteur`, `une page garde ses messages (sans ceux sans auteur), more et le curseur` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |
| M2 | `bridge-map.ts` | Remplacer `r.code === notMemberCode` par `false` dans `toOutcomes` | `traduit le refus d'appartenance et garde les autres erreurs` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |
| M3 | `bridge-map.ts` | Dans `toCursor`, toujours renvoyer `{ updatedAt: iso(next.updatedAt), id: next.id }` | `le curseur garde l'id seulement quand il y en a un` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-map.test.ts` |

---

## 4. `apps/web/src/services/message` (Pont — descente : serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| S1 | `database/message.bridge.ts` | Retirer `createdAt: { gte: bridgeCreatedAtFloor(cursor) }` du `where` incrémental | `avec curseur : lit par ordre d'arrivée dans une fenêtre de date bornée` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S2 | `database/message.bridge.ts` | Retirer `deletedAt: null` de `base` | `lit dans l'organisation de la session, sans messages supprimés ni sans auteur` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S3 | `database/message.bridge.ts` | Retirer `channel: { orgId }` de `base` | `lit dans l'organisation de la session, sans messages supprimés ni sans auteur` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S4 | `database/message.bridge.ts` | Remplacer `take: BRIDGE_PAGE_SIZE + 1` par `take: BRIDGE_PAGE_SIZE` | `page pleine : rend 100 messages, more et le curseur du dernier` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S5 | `database/message.relayed.ts` | Retirer `updatedAt: new Date()` du `createMany` | `arrivée : updatedAt posé à l insertion › createRelayedMessage` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
| S6 | `database/message.mutations.ts` | Retirer `updatedAt: new Date()` du `createMany` | `arrivée : updatedAt posé à l insertion › createMessage` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-bridge.unit.test.ts` |
