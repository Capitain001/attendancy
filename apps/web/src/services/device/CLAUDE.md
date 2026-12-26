# Service : device

Gère la sécurité et l'historique des connexions des utilisateurs en identifiant les appareils physiques (via un cookie opaque) et en traçant chaque session de connexion.
2 modèles Prisma : `UserDevice` et `UserSession`.

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/device.mutations.ts` | `captureLoginDeviceAction`, `endSessionOnLogoutAction`, `revokeSessionAction`, `revokeDeviceAction` |
| `actions/device.queries.ts` | `getMyDevicesAction`, `getMySessionsAction` |
| `actions/device.rpc.ts` | Authenticated RPC actions for device registration, logout and push token |
| `server/device-session.ts` | Server-only orchestration for session capture/expiration; not a public Server Action |
| `actions/index.ts` | Barrel exports des actions |
| `cache.ts` | `DEVICE_GRAPH` — enregistré dans `src/cache/server/key.ts` |
| `database/device.mutations.ts` | `upsertDeviceOnLogin`, `expireSessionOnLogout`, `revokeSession`, `revokeDevice`, `touchSessionActivity` |
| `database/device.queries.ts` | Lectures avec `"use cache"` (`getUserDevices`, `getUserSessions`, `getSession`) et lecture fraîche (`getDeviceKeys`) |
| `database/index.ts` | Barrel interne (non exporté) |
| `generated.types.ts` | Types générés automatiquement (DTOs de lecture) |
| `index.ts` | Point d'entrée du service (export actions + types) |
| `server.ts` | Point d'entrée server-only inter-services (`getDeviceKeys`, `getPushTokens`, `clearPushTokens`) |
| `types.ts` | DTOs et types du domaine |
| `utils.ts` | Décodage léger du JWT. ⚠ Ne pas importer côté Edge Runtime. |
| `validation.ts` | `captureLoginDeviceSchema`, `endSessionOnLogoutSchema`, `revokeSessionSchema`, `revokeDeviceSchema` |
## Invariants

- Identité vs Historique : `UserDevice` (machine physique persistante) vs `UserSession` (occurrence temporelle de connexion).
- Révocation d'un appareil révoque automatiquement toutes ses sessions actives, mais ne supprime pas l'historique.
- Cycle de vie du device_id : L'ID de l'appareil est généré côté Edge (middleware) et stocké dans un cookie `httpOnly`. N'est jamais généré par Prisma.
- Best-effort au Login/Logout : L'enregistrement du device ne doit jamais bloquer le flux principal d'authentification Supabase.
- RPC : `userId` est toujours dérivé de l'identité vérifiée du Bearer ; les helpers internes `server/device-session.ts` ne sont pas exposés comme Server Actions.
- Absence de suppression dure (Hard Delete) : Le cycle de vie est géré via `revokedAt` et des statuts (ACTIVE/REVOKED/EXPIRED) pour conserver la trace d'audit.

- Token FCM (`UserDevice.pushToken`) : présent = cette installation peut recevoir. Écrit par `setPushTokenAction` seulement, effacé à la déconnexion, à la révocation et quand FCM le déclare mort. Lu par `getPushTokens(userId, app)` via `server.ts`, sans cache.
- `UserDevice.app` est déclarée par le client : routage seulement, jamais une autorisation.
- Une connexion jamais vue (`authSessionId`) lève la révocation d'un appareil ; un rappel avec la même connexion ne la lève pas.

## Points d'extension (⚠)

- Révocation active Supabase : Synchroniser le `revokeDeviceAction` avec l'API Admin Supabase via `authSessionId` pour déconnecter réellement l'utilisateur côté serveur d'authentification.
- Détection d'appareil inconnu (Envoi de mail/notification "Nouvelle connexion détectée sur votre compte").

## Commandes

Générer l'index API, les types et le résumé pour ce service :
```bash
npx tsx scripts/generate/api/api.ts device
npx tsx scripts/generate/types/types.ts device
npx tsx scripts/generate/summary/summary.ts device
```
