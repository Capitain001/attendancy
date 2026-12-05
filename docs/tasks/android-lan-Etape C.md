
J'ai relu la documentation Android officielle sur les pages de 16 Ko, et elle précise un point que je n'avais pas : avec le NDK r27 ou moins, une bibliothèque compilée sans les bons drapeaux peut **planter à l'exécution** sur un appareil à pages de 16 Ko (erreur de segmentation). Le NDK r28 et suivants compile aligné 16 Ko par défaut ; pour r27 et moins, il faut passer `-Wl,-z,max-page-size=16384` et `-Wl,-z,common-page-size=16384`. Ton NDK est le 27.3, il faut donc les deux drapeaux. Ta date est confirmée : à partir du 1er février 2027, une mise à jour qui ne supporte pas les pages de 16 Ko ne pourra plus être publiée. Seule la bibliothèque Rust est concernée (pas de `libc++_shared`).

## 1. Drapeaux de l'éditeur de liens (64 bits seulement)

```toml
# .cargo/config.toml
[build]
target-dir = "D:/cargo-target/attendancy"

# Pages de 16 Ko (Google Play, échéance du 1er février 2027). Nécessaire avec le NDK r27 ou moins ;
# inutile avec r28+, mais sans effet néfaste. La contrainte ne concerne que le 64 bits.
[target.aarch64-linux-android]
rustflags = ["-C", "link-arg=-Wl,-z,max-page-size=16384", "-C", "link-arg=-Wl,-z,common-page-size=16384"]

[target.x86_64-linux-android]
rustflags = ["-C", "link-arg=-Wl,-z,max-page-size=16384", "-C", "link-arg=-Wl,-z,common-page-size=16384"]
```

Cela déclenche une recompilation complète pour ces cibles. Une variable d'environnement `RUSTFLAGS` définie par ailleurs prendrait le pas sur ce fichier (comportement standard de Cargo).

## 2. Signature de la version publiée

```kotlin
// apps\chat\src-tauri\gen\android\app\build.gradle.kts
// 1) après le bloc `tauriProperties` :
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) {
        file.inputStream().use { load(it) }
    }
}

// 2) dans `android { ... }`, avant `buildTypes` :
    signingConfigs {
        create("release") {
            if (keystoreProperties.isNotEmpty()) {
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
            }
        }
    }

// 3) dans `getByName("release") { ... }`, ajouter en première ligne :
            if (keystoreProperties.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
```

```
# apps\chat\src-tauri\gen\android\keystore.properties   (NE PAS COMMITER : l'ajouter au .gitignore)
keyAlias=upload
keyPassword=<mot de passe>
storeFile=C:/chemin/absolu/vers/upload-keystore.jks
storePassword=<mot de passe>
```

Création de la clé d'envoi (PowerShell, hors du dépôt, avec une sauvegarde) :

```
keytool -genkey -v -keystore C:\chemin\vers\upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Avec la signature d'application gérée par Play (le choix par défaut pour une nouvelle application), cette clé n'est que la clé d'**envoi** : en cas de perte, Google peut la réinitialiser (à confirmer dans la console).

## 3. Numéro de version

```json
// apps\chat\src-tauri\tauri.conf.json : ajouter dans "bundle"
    "android": {
      "versionCode": 1
    },
```

Chaque envoi sur Play exige un `versionCode` strictement plus grand. Si le CLI refuse cette clé, dis-le-moi : je le fixerai directement dans `tauri.properties`.

## 4. Construire et vérifier

Un APK de **release** d'abord (R8 actif, `usesCleartextTraffic=false`), pour vérifier ce que le build debug ne montre pas :

```
$env:ANDROID_HOME='D:\ANDROID'; $env:NDK_HOME='D:\ANDROID\ndk\27.3.13750724'; $env:JAVA_HOME='C:\Program Files\Java\jdk-21'
cd apps\chat
bun run tauri android build --apk --target aarch64 armv7
```

Désinstalle d'abord la version debug (signature différente), installe l'APK de release, et refais l'essai complet : ouvrir le salon, notification, invité qui trouve le salon, messages, retrait des récents. C'est ce qui prouve que le plugin Kotlin survit à R8 (règle `proguard-lan.pro`) et que les sockets natifs ne sont pas gênés par l'interdiction du trafic en clair.

Vérification des 16 Ko, sur l'APK extrait (PowerShell). Remplace `<version>` par ta version de build-tools (35.0.0 ou plus) :

```
D:\ANDROID\ndk\27.3.13750724\toolchains\llvm\prebuilt\windows-x86_64\bin\llvm-objdump.exe -p lib\arm64-v8a\libattendancy_chat_lib.so | Select-String -Pattern "LOAD"
D:\ANDROID\ndk\27.3.13750724\toolchains\llvm\prebuilt\windows-x86_64\bin\llvm-readelf.exe -Wl lib\arm64-v8a\libattendancy_chat_lib.so | Select-String -Pattern 'LOAD|RELRO|Type'
D:\ANDROID\build-tools\<version>\zipalign.exe -c -P 16 -v 4 app-release.apk
```

Résultats attendus :
- Premier : tous les `LOAD` en `align 2**14` ou plus.
- Deuxième : si un segment `GNU_RELRO` existe, `(VirtAddr + MemSiz) % 0x4000` doit valoir zéro (règle détaillée dans la page Android), ou aucune donnée inscriptible ne suit dans le même segment `LOAD`.
- Troisième : la dernière ligne doit dire « Verification successful ».

Puis l'AAB pour Play :

```
bun run tauri android build --aab --target aarch64 armv7
```

Et, si tu installes `bundletool` : `bundletool dump config --bundle=<fichier>.aab | Select-String alignment` doit afficher `PAGE_ALIGNMENT_16K`. Tes deux appareils ne sont pas à pages de 16 Ko, donc ces contrôles statiques sont ta vérification principale. Pour tester en réel, il faudrait un émulateur avec l'image Android 15 « 16 KB Page Size » (il faudrait alors aussi compiler la cible `x86_64`). C'est facultatif à ce stade.

## 5. Déclaration Play du service de premier plan

Texte proposé pour le formulaire « services de premier plan » (la console peut aussi demander une vidéo de démonstration, à vérifier au moment du dépôt) :

- **Type** : `specialUse` (sous-type : `Hosts an offline local-network chat relay`).
- **Utilisation** : « The user opens a local chat room; the app starts a small server so nearby devices on the same Wi-Fi can exchange messages without Internet. The foreground service keeps the server running while the room is open and the screen is off or the app is in the background. »
- **Impact si le service ne tourne pas** : « Nearby devices lose the connection and messages stop being delivered until the app returns to the foreground. »
- **Démarrage et arrêt** : « Started only when the user taps “Open the room”; stopped when the user closes the room or removes the app from recents. A persistent notification is shown while it runs. »
- **Pourquoi pas un autre type** : aucun type standard ne couvre un serveur local ; `connectedDevice` vise du matériel externe. `dataSync` a une limite de durée sur Android 15 (de mémoire, à vérifier).

## 6. Autres éléments Play, brièvement

- Cible : tu es à `targetSdk 36`. Quand Play exigera la 37 (probablement en 2027, supposé), la permission réseau local d'Android 17 devra être ajoutée, comme vu avant.
- Le verrou de réveil est tenu pendant tout le salon : surveille « verrous de réveil » dans Android vitals après la mise en ligne.
- Politique de confidentialité, formulaire « Sécurité des données » (il doit décrire toute l'application, pas seulement la partie LAN), évaluation du contenu.
- Une question : les utilisateurs finaux sont-ils des adultes (enseignants, personnel), ou aussi des élèves mineurs ? Si l'application s'adresse à des mineurs, des règles supplémentaires de Play s'appliquent (public cible).

## Suite

Dis-moi ce que donnent les vérifications du paragraphe 4, ou les erreurs de compilation. Ensuite, deux chantiers sont prêts : la fédération du salon public (phase 3), et les essais terrain restants avec les téléphones hôtes (T3 : deux hôtes sur la zone ; T4 : points d'accès différents). Lequel veux-tu en premier ?