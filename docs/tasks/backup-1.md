
Tes fichiers confirment l'approche et modifient quelques points du temps 2. Je ne code qu'après ton accord. Seul ce qui change par rapport au plan est listé.

Ce que tes fichiers changent

1. L'architecture matérielle n'entre pas en jeu. Tu as raison : le Rust se compile pareil pour armv7 et aarch64, et un service Kotlin ne dépend pas de l'ABI. Seule la version d'Android compte. Avec minSdk = 24, je garde le code par version : pas de canal de notification ni de startForegroundService avant Android 8, permission de notification seulement à partir d'Android 13. Ton testeur armv7 reste donc utilisable s'il est assez récent.

2. usesCleartextTraffic vaut false en release. Cela confirme ce que je supposais : le WebSocket du navigateur ne passerait qu'en debug. Les sockets natifs du plugin ne dépendent pas de cette politique, d'après ce que je sais. Je n'ai pas pu le vérifier ici : à confirmer sur une build release signée.

3. Rust vers Kotlin sans toucher au JavaScript.

Tu édites déjà gen/android à la main (MainActivity.kt), donc le service vit dans le module de l'app.
Un plugin Tauri mobile, enregistré depuis l'app elle-même, expose start et stop du service.
Les commandes Rust existantes l'appellent : lan_host_start démarre le service avant d'ouvrir le relais, lan_host_stop l'arrête. Le service dure donc exactement autant que le relais. Les noms exacts de l'API Tauri sont à confirmer à la compilation.

4. Type de service : connectedDevice, vérifié dans la doc Android.

Android 14 et plus exigent de déclarer le type et la permission FOREGROUND_SERVICE_CONNECTED_DEVICE.
Le type exige aussi une permission parmi CHANGE_NETWORK_STATE, CHANGE_WIFI_STATE ou CHANGE_WIFI_MULTICAST_STATE. Je déclare la dernière, qui sert aussi au verrou multicast (une seule permission pour deux usages).
Une publication sur le Play Store pourrait contester ce type. Le repli serait specialUse, avec une justification à rédiger. En APK direct, aucun contrôle. Je pars sur l'APK direct sauf indication contraire.

5. Permissions ajoutées au manifest : FOREGROUND_SERVICE, FOREGROUND_SERVICE_CONNECTED_DEVICE, CHANGE_WIFI_MULTICAST_STATE, ACCESS_WIFI_STATE, WAKE_LOCK, POST_NOTIFICATIONS. AndroidManifest.xml est livré en entier.

6. Démarrage depuis le premier plan. Android 12 et plus interdisent de lancer un service de premier plan depuis l'arrière-plan. Il part donc du bouton « Ouvrir le salon ». C'est là que la permission de notification est demandée, avant le démarrage du service. Si elle est refusée, le service tourne quand même avec sa notification masquée, et l'écran l'indique.

7. Plus de bouton « Fermer » dans la notification. Je l'avais annoncé, mais il obligerait Kotlin à rappeler Rust ou le JavaScript. La notification ouvre l'app, et le salon se ferme dans l'app.

8. Batterie. Un lien « Réglages de la batterie » ouvre l'écran système d'optimisation, sans la permission spéciale que Google réserve aux cas restreints. Les gestionnaires de batterie des constructeurs peuvent tuer l'app malgré le service : un hôte tué ferme le relais, ses invités se reconnectent en vain, et au relancement l'app n'a plus de salon ouvert.

9. Côté invité, le verrou multicast est pris pendant la recherche des salons, sans service de premier plan. C'est le même plugin.

Le temps 1 est inclus dans la livraison
canHost n'exclut plus Android (iOS reste exclu).
Un avertissement s'affiche à l'hôte : garder l'app ouverte, et le lien vers les réglages de batterie.
Le pont de l'hôte relit l'instantané au retour au premier plan, car une WebView en pause rate des événements. Seul host.ts change pour cela.
Fichiers livrés

AndroidManifest.xml (complet), LanServicePlugin.kt et LanHostService.kt (nouveaux), lan.rs, lib.rs, host.ts, session.ts, LanPage.tsx. MainActivity.kt et build.gradle.kts ne changent pas.

Ce que je ne pourrai pas vérifier ici

Tout le Kotlin, la compilation Android et le comportement réel sur appareil. Je te donnerai une liste d'essais à la main : écran éteint 5 minutes avec un invité connecté, application retirée des récents, notification refusée, partage de connexion activé.

Dis « go » pour que je livre le tout en un seul message.

le format doit etre adapter pr playstore

Je prends Play Store comme cible. Ce que dit la documentation de Google change le choix du type de service et ajoute deux contraintes de publication qui touchent toute l'app. Voici les amendements, sans code.

Ce qui change

1. Le type de service passe de connectedDevice à specialUse.

Play demande une déclaration par type de service dans la Play Console, avec une description et le lien d'une vidéo qui montre comment l'utilisateur déclenche la fonction.
Les cas d'usage approuvés pour connectedDevice visent l'appairage d'un appareil externe (Bluetooth, par exemple). Héberger un relais de discussion pour d'autres téléphones n'y entre pas, et un refus bloquerait la publication.
specialUse est le type prévu pour les usages hors liste. Il exige la permission FOREGROUND_SERVICE_SPECIAL_USE et, dans le manifest, une propriété qui décrit l'usage (le sous-type) ; Play examine ces cas à la main.
Je ne peux pas prédire la décision de Google, mais c'est le chemin documenté pour ton cas.
Je garde CHANGE_WIFI_MULTICAST_STATE pour le verrou multicast : c'est une permission normale, sans déclaration Play.

2. Livraison supplémentaire : le dossier de déclaration Play.

Le texte de description du service (en anglais, la console l'attend ainsi).
La valeur du sous-type du manifest.
Un scénario de vidéo : ouvrir le salon, verrouiller l'écran, montrer la notification, puis un second appareil qui reçoit toujours les messages.
Une notification au libellé exact : « Salon local ouvert », sans formulation trompeuse.

3. Format : bundle (AAB) et architectures.

Play n'accepte que les bundles : tauri android build --aab. L'APK reste utile pour les essais directs.
Garde aarch64 et armv7 dans le bundle : Play impose le 64 bits, et ton testeur armv7 continue de fonctionner. Play distribue chaque appareil avec sa seule architecture.

4. Contrainte de publication, indépendante du LAN : les pages mémoire de 16 Ko.

Les apps qui visent Android 15 ou plus (la tienne vise 36) et contiennent du code natif doivent le supporter sur les appareils 64 bits. À partir du 1ᵉʳ février 2027, une mise à jour qui ne le supporte pas ne pourra plus être publiée.
Ton code natif (Rust, via Tauri) est concerné pour arm64-v8a et x86_64.
À vérifier sur ta chaîne : avec un NDK r28 ou plus, l'alignement est normal ; avec un NDK plus ancien, il faut passer un drapeau de l'éditeur de liens pour le Rust.
Je n'ai pas ta version de NDK. Je te donnerai la commande de vérification de Google sur le bundle construit.

5. Inchangé et compatible Play.

Pas de permission d'exemption de batterie (Play la restreint) : le lien vers les réglages système suffit.
usesCleartextTraffic à false en release n'est pas un problème : le ws:// local passe par le socket natif.
Ce qu'il me faut en plus
La version de NDK installée (sdkmanager --list_installed, ligne ndk;…) et la version du plugin Android Gradle (fichier build.gradle.kts racine du projet gen/android).

La livraison reste celle annoncée : AndroidManifest.xml complet (avec specialUse), LanServicePlugin.kt, LanHostService.kt, lan.rs, lib.rs, host.ts, session.ts, LanPage.tsx, plus le dossier de déclaration. Dis « go » et je l'envoie en un seul message.


$env:ANDROID_HOME='D:\ANDROID'; $env:NDK_HOME='D:\ANDROID\ndk\27.3.13750724'; $env:JAVA_HOME='C:\Program Files\Java\jdk-21'
Version du NDK installée :
ndk;27.3.13750724 (dossier D:\ANDROID\ndk\27.3.13750724)
Version du plugin Android Gradle (AGP) :
8.11.0 (ligne 7 dans apps/chat/src-tauri/gen/android/build.gradle.kts : classpath("com.android.tools.build:gradle:8.11.0"))