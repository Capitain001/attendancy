<!-- apps/chat/src/lan/MUTATIONS.md -->

# Catalogue des tests par mutation (`apps/chat/src/lan`)

Ce document recense les mutations (casses volontaires) permettant de vérifier que chaque garde-fou de la découverte LAN (`discovery-controller.ts`) fait bien échouer un test précis.

> **Règle :** appliquer **une seule** mutation à la fois, lancer la commande associée (qui **doit échouer** avec un code de sortie non nul), puis annuler immédiatement la modification avant de passer à la suivante.

> Les sections 2 à 8 couvrent le pont LAN (descente, montée, signal) : leurs fichiers sont hors de ce dossier (sauf `bridge-map.ts` et `bridge-signal.ts`), les chemins sont donnés en entier.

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
| B5 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche cycle complet (`if (full)`), remplacer `chain < maxChain` par `true` | `page pleine : relit tout de suite, dans la limite de maxChain` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B6 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `failures += 1` | `échec de lecture : recul, puis reprise au rythme normal` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
| B7 | `packages/chat/src/bridge-down.ts` | Dans `read`, retirer `if (!internet.enabled()) return` | `Internet coupé : aucune lecture ; rétabli : lecture immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.test.ts` |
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

---

## 5. `packages/chat/src/bridge-up.ts` (Pont — montée : déclenchement par l'arrivée)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| G1 | `packages/chat/src/bridge-up.ts` | Dans `announce`, remplacer `Date.now() + gather < due` par `false` (un minuteur déjà armé n'est jamais avancé) | `avance un minuteur d'intervalle plus lointain` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G2 | `packages/chat/src/bridge-up.ts` | Dans `announce`, remplacer `timer === undefined || Date.now() + gather < due` par `true` (la fenêtre est repoussée à chaque arrivée) | `la fenêtre n'est pas repoussée par un trafic continu`, `ne recule pas un minuteur déjà plus proche que gather` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G3 | `packages/chat/src/bridge-up.ts` | Dans `announce`, retirer `failures > 0 ||` (une arrivée raccourcit le recul après échec) | `le délai croissant après échec reste prioritaire sur le groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G4 | `packages/chat/src/bridge-up.ts` | Dans `flush`, remplacer le dernier `return fresh ? gather : interval` par `return gather` | `un message à réessayer (retry) ne boucle pas au rythme du groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |
| G5 | `packages/chat/src/bridge-up.ts` | Dans `flush`, retirer `fresh = false` posé juste après le calcul de `items` (le marqueur ne se remet jamais à zéro) | `un message à réessayer (retry) ne boucle pas au rythme du groupage` | `cd packages/chat && bun x vitest run tests/bridge-up.gather.test.ts` |

---

## 6. `packages/chat/src/bridge-down.ts` (Pont — descente : signal)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| W1 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche cycle complet, remplacer `(connected ? safety : interval)` par `interval` | `signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W2 | `packages/chat/src/bridge-down.ts` | Dans `read`, branche lecture ciblée, remplacer `targeted.filter((id) => !parked.has(id))` par `channels().filter((id) => !parked.has(id))` | `signal reçu : seul le canal concerné est relu, après coalesce, avec son curseur` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W3 | `packages/chat/src/bridge-down.ts` | Dans `wake`, remplacer `if (woken.size === 0) wakeSince = Date.now()` par `wakeSince = Date.now()` (la fenêtre est repoussée) | `une rafale de signaux est regroupée en une lecture, sans repousser la fenêtre` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W4 | `packages/chat/src/bridge-down.ts` | Dans `plan`, remplacer `Math.max(wakeSince + coalesce, lastWake + gap)` par `wakeSince + coalesce` | `deux lectures ciblées sont espacées d'au moins gap`, `un signal reçu pendant une lecture en vol n'est pas perdu : relu juste après` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W5 | `packages/chat/src/bridge-down.ts` | Dans `plan`, remplacer `woken.size > 0 && failures === 0` par `woken.size > 0` | `après une erreur serveur, le délai croissant l'emporte sur un signal arrivé pendant la lecture` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W6 | `packages/chat/src/bridge-down.ts` | Dans `connection`, retirer `fullDue = Date.now()` de la branche connexion | `signal connecté : lecture complète immédiate, puis filet de sécurité espacé de safety` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W7 | `packages/chat/src/bridge-down.ts` | Dans `connection`, retirer la ligne `fullDue = Math.min(fullDue, Date.now() + interval)` de la branche perte (le bloc `else if (failures === 0)` devient vide) | `signal coupé : retour au rythme normal ; reconnecté : lecture complète immédiate` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W8 | `packages/chat/src/bridge-down.ts` | Dans `wake`, retirer `|| !channels().includes(channelId)` | `un canal écarté ou inconnu de l'hôte : signal ignoré` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W9 | `packages/chat/src/bridge-down.ts` | Dans `stop`, retirer `unsubscribeSignal?.()` | `stop : le signal est désabonné` | `cd packages/chat && bun x vitest run tests/bridge-down.signal.test.ts` |
| W10 | `packages/chat/src/bridge-down.ts` | Dans `connection`, remplacer `} else if (failures === 0) {` par `} else {` (la perte du signal écourte le recul après échec) | `la perte du signal pendant un recul ne raccourcit pas le délai croissant`, `des pertes de signal répétées pendant la panne ne plafonnent pas le recul` | `cd packages/chat && bun x vitest run tests/bridge-down.backoff.test.ts` |

---

## 7. `bridge-signal.ts` (Pont — descente : souscription temps réel de l'hôte)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| K1 | `bridge-signal.ts` | Remplacer `by === selfUserId || ` par rien dans le filtre du message (plus d'anti-écho) | `ignore ses propres envois (anti-écho)` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K2 | `bridge-signal.ts` | Retirer `|| !channels().includes(channelId)` du filtre du message | `ignore un canal qui n'est pas à l'hôte, en suivant la liste courante` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K3 | `bridge-signal.ts` | Dans l'écouteur d'Internet, retirer `close()` de la branche « coupé » | `Internet coupé : ferme le canal et signale la perte ; rétabli : en rouvre un` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K4 | `bridge-signal.ts` | Dans le callback de `subscribe(status)`, retirer `if (current !== channel) return` | `désabonnement : ferme le canal, plus de réveil, de statut ni de réouverture` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |
| K5 | `bridge-signal.ts` | Dans `open`, retirer `current || ` de la garde (un retour d'Internet répété ouvre un second canal) | `un retour d'Internet répété n'ouvre pas deux canaux` | `bun x vitest run apps/chat/src/lan/__tests__/bridge-signal.test.ts` |

---

## 8. `apps/web/src/services/message` (Pont — signal : serveur)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| E1 | `signal.ts` | Dans `signalBridge`, remplacer `[...new Set(input.channelIds)]` par `[...input.channelIds]` | `une émission par canal distinct, sur le sujet de l'organisation, puis fermeture` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E2 | `signal.ts` | Dans `emit`, retirer `await client.removeChannel(channel)` | `une émission par canal distinct, sur le sujet de l'organisation, puis fermeture` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E3 | `signal.ts` | Dans `signalBridge`, retirer le `try / catch` autour de `after(task)` | `hors requête (after indisponible) : ignoré, sans exception` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E4 | `signal.ts` | Dans `emit`, remplacer `Promise.allSettled(` par `Promise.all(` | `l'échec d'un canal n'empêche ni les autres ni la fermeture, et ne rejette jamais` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.unit.test.ts` |
| E5 | `actions/message.mutations.ts` | Dans `createMessageAction`, remplacer `if (message.created)` par `if (true)` | `rejeu (created: false) : aucun signal` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.actions.unit.test.ts` |
| E6 | `actions/message.relayed.ts` | Dans `createRelayedMessagesAction`, retirer `if (data.created)` (tout canal est signalé, rejeu compris) | `un seul signal, pour les canaux distincts où un message a été créé`, `que des rejeux ou des refus : aucun signal` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.actions.unit.test.ts` |

---

## 9. `local-network-notice.ts` (iOS — Brique 6 : autorisation réseau local)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| N1 | `local-network-notice.ts` | Dans `describeLocalNetworkNotice`, faire rendre `null` au cas `'unknown'` | `explique où l'autoriser quand l'état est inconnu, sans en faire une erreur` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
| N2 | `local-network-notice.ts` | Dans le cas `'denied'`, remplacer `tone: 'error'` par `tone: 'info'` | `signale le refus comme une erreur, avec le chemin des réglages` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
| N3 | `local-network-notice.ts` | Déplacer `case 'granted':` hors du `return null` (l'accès accordé affiche un avis) | `ne dit rien quand elle est sans objet ou accordée` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |

---

## 10. `lan-capabilities.ts` (iOS — Brique 5 : capacités de la page LAN)

| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
|---|---|---|---|---|
| H1 | `lan-capabilities.ts` | Dans `resolveHostingNote`, retirer `if (!platform.canHost) return null` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
| H2 | `lan-capabilities.ts` | Dans `resolveHostingNote`, retirer la ligne `if (platform.hasKeepAliveService) return 'keepAlive'` | `Android : héberge, recherche, note du service de maintien` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
| H3 | `lan-capabilities.ts` | Dans `resolveLanCapabilities`, remplacer `platform.discovery.includes('beacon')` par `true` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement`, `la recherche suit la stratégie de balise, pas la plateforme` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
| H4 | `lan-capabilities.ts` | Dans `resolveLanCapabilities`, remplacer `canHost: platform.canHost` par `canHost: true` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
| H5 | `lan-capabilities.ts` | Dans `resolveHostingNote`, remplacer le dernier `return 'foregroundOnly'` par `return 'firewall'` | `iOS une fois l'hébergement ouvert : seulement au premier plan` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
