# Brief : notifications, côté application enseignant et réglages

Dépôt `attendancy` (monorepo bun). **Applique d'abord `notifications-fcm.patch`** : le serveur est fait, ne le modifie pas.
Les textes d'interface sont en français. Lis les `CLAUDE.md` concernés avant d'écrire.

## Règles
- Noms de fichiers et de fonctions qui décrivent leur contenu.
- Pas de logique ni de construction d'URL dans le JSX : fonctions pures, testées.
- Pas de sur-ingénierie. Aucun code Kotlin écrit à la main.
- Ne jamais logguer le token de l'appareil. Aucune clé de compte de service côté client.
- N'envoie jamais `userId` au serveur : il vient de la session.

## Disponible (via `@attendancy/rpc`, service notification)
- `registerPushDeviceAction({ token, platform: "android", appId })`
- `unregisterPushDeviceAction({ token })`
- `getCourseReminderPreferenceAction()` → `{ data: { courseReminderMinutes: number | null } }`
- `updateCourseReminderPreferenceAction({ courseReminderMinutes })` : 5, 10, 15, 30, 60 ou `null` (désactivé)

## Tâche 1 : réglage du rappel
- Ajouter « Rappel avant le cours » (Désactivé, 5, 10, 15, 30, 60 min ; défaut 15) dans `apps/web/src/app/(app)/[slug]/settings/notifications/page.tsx`.
- L'app enseignant n'a pas d'écran de réglages : y ajouter le même choix dans `apps/teacher/src/routes/_app/notifications.tsx`, avec un composant partagé.
- Hooks React Query pour lire et écrire ; erreur affichée en toast.

## Tâche 2 : FCM dans `apps/teacher` (Android)
Plugin : https://github.com/Choochmeque/tauri-plugin-notifications (lire son README, l'API peut avoir évolué).
- Cargo : `tauri-plugin-notifications = { version = "0.5", features = ["push-notifications"] }` ; l'initialiser dans `src-tauri/src/lib.rs`.
- JS : `@choochmeque/tauri-plugin-notifications-api` ; ajouter les permissions dans `src-tauri/capabilities/default.json`.
- Après connexion : demander la permission (Android 13+), créer le canal, `registerForPushNotifications()`, puis `registerPushDeviceAction` (`appId: "io.attendancy.teacher"`). Refus de permission : l'app fonctionne normalement.
- Ré-enregistrer à chaque démarrage (le token change).
- À la déconnexion : `unregisterPushDeviceAction` **avant** `logout()`.
- Toucher la notification (`onAction`) : une fonction pure `resolveNotificationRoute(data)`, testée.
  - `kind: "CLOSE_SESSION"` → `/closing/$scheduleId` (`scheduleId` = `data.resourceId`)
  - `kind: "COURSE_REMINDER"` → écran de la séance
  - autre ou données manquantes → `/notifications`
  - Cas à vérifier : app fermée, en arrière-plan, au premier plan (au premier plan, un toast suffit), utilisateur déconnecté.

## Tâche 3 : configuration Android
- `google-services.json` du projet Firebase (application `io.attendancy.teacher`), **même projet** que le compte de service du serveur.
- Gradle : classpath `com.google.gms:google-services:4.4.2` et plugin appliqué dans le module app.
- `src-tauri/gen/` est ignoré par git : garder la configuration ailleurs et la recopier depuis `scripts/build-android.mjs`, de façon rejouable.

## Terminé quand
`bun run check-types` passe (web et teacher), les tests passent, et sur un vrai téléphone : permission demandée, ligne créée dans `PushDevice`, notification reçue app fermée, toucher qui ouvre le bon écran.
Dis clairement ce que tu n'as pas pu tester.
