contexte : nous allons implementer une page /lan qui servira a tester le local chat lan pure sans couplage online 

plan de la tache :

## details
**1. L'interrupteur reste dans `packages/cache`, .**
- Il ressemble à `reachability.ts` par sa forme (un store externe), mais pas par son rôle. `reachability` observe qu'un appel a échoué, l'interrupteur est une décision de l'utilisateur.
- Il doit être dans `cache` parce que `client.ts` initialise `onlineManager` à l'import, et que `auth` importe `cache` et non l'inverse.
- Je ne touche pas `useIsOffline`. L'interrupteur pilote `onlineManager`, et ta première ligne `isDeviceOffline` le lit déjà : l'en-tête affiche donc « hors ligne » sans modification.
- `client.ts` remplace l'écouteur par défaut de `onlineManager`. Le statut devient `navigator.onLine` ET l'interrupteur, sinon l'événement `online` du navigateur annulerait l'interrupteur.

**2. Trois points de coupure, tous dans des endroits que tu m'as montrés.**
- **`onlineManager`** : les requêtes se mettent en pause.
- **`api.ts` (`send`)** : c'est le passage obligé de tout appel RPC. Interrupteur coupé, il rejette un `NetworkError` sans faire de `fetch` et sans appeler `reportUnreachable`, puisque ce n'est pas une panne. Le moteur lit ce rejet comme « hors ligne » et laisse les messages en attente. Mon `probe` dans `ChatSyncProvider` devient inutile.
- **`supabase.ts`** : un `fetch` surchargé (`global.fetch`) qui rejette quand l'interrupteur est coupé. Un renouvellement de jeton échoue alors en erreur réseau récupérable, donc en `offline-stale`, le chemin que ton code gère déjà. Je coupe aussi `stopAutoRefresh()` et le relance (`startAutoRefresh()`) à la réactivation.

**3. `reachability.ts`.** Sa sonde de reprise ferait du trafic Internet malgré l'interrupteur : elle ne s'exécute plus quand il est coupé, et part immédiatement à la réactivation.

**4. Lecture synchrone au démarrage.** La valeur est persistée dans `localStorage` et lue à l'import. `AppRouter` affiche `AuthLoading` tant que `getSession` n'a pas répondu, ce qui bloquerait aussi `/lan` si un jeton expiré tente un renouvellement sur un Wi-Fi sans Internet. Avec l'interrupteur déjà coupé, le renouvellement échoue instantanément.

**5. `ChatSyncProvider`.** Son écouteur `window 'online'` devient un abonnement à `onlineManager`. Le flush part dès la réactivation, au lieu d'attendre les 15 s du minuteur.

**6. Realtime.**
- `use-realtime-chat.ts` reçoit `enabled` (par défaut `true`), que `useChat` alimente depuis `onlineManager`.
- Le nettoyage de l'effet retire déjà le canal, et la bibliothèque ferme la socket quand il n'y en a plus.
- À la réactivation, `reconnectCount` repart à zéro, donc le `refetchMessages` de `useChat` ne se déclenche pas. Les messages sont rattrapés par la reconnexion de TanStack (`refetchOnReconnect`), mais une édition ou une suppression survenue pendant la coupure peut mettre jusqu'à 30 s à apparaître (le `staleTime` des messages).

**7. Appareil sans session : ça ne complique pas, je le garde.**
- `/lan` hors de `_app` n'a aucune garde. `useAuthUser` donne l'identité même hors ligne, y compris en session périmée.
- Sans session, le repli est l'id d'appareil (`getDeviceId`, déjà en `localStorage`) et un nom local. Il demande une ligne d'export dans l'index d'`auth`.

## Plan à jour

1. **Route `/lan` + salon autonome.**
   - Rôles Héberger/Rejoindre (Héberger sur desktop seulement), saisie `adresse:port`, port/jeton/canal fixes, pas de `members`.
   - Refus de démarrer si un relais `/local` est ouvert.
   - Identité : session sinon id d'appareil.
   - Un extrait `<Link to="/lan">` pour la page channels, que tu places toi-même.
2. **Visuel d'état.** Trace des transports : état, rôle, adresse, pairs côté hôte, compteurs, délai d'ack, journal filtré de 50 événements.
3. **Interrupteur Internet.**
   - Nouveau `connectivity.ts` dans `cache`, et `client.ts`.
   - Dans `auth` : `api.ts`, `supabase.ts`, `reachability.ts`, et une ligne d'export dans l'index.
   - `ChatSyncProvider`, `use-realtime-chat.ts`, `useChat.ts`.
   - Le bouton sur `/lan`.
4. **Découverte par balise UDP**, avec la saisie manuelle en repli.

## À vérifier à la main (étape 3)

- Interrupteur coupé : l'onglet Réseau ne montre aucune requête, ni vers l'API, ni vers Supabase, ni la sonde.
- Un message écrit sur `/channels` reste en attente, puis part après réactivation.
- Relancer l'app avec l'interrupteur coupé : l'écran de chargement ne s'attarde pas.


Au passage : sur un appareil neuf et interrupteur coupé, `login` répondrait « Email ou mot de passe incorrect » à une simple erreur réseau. C'est déjà le comportement actuel hors ligne, je n'y touche pas.
