Ran check D:\KEYS and keytool
Ran generate upload keystore and keystore.properties
Ran regenerate keystore with cryptographic random password
Ran build signed release APK and AAB

Keystore généré dans `D:\KEYS\attendancy-chat-upload.jks` et `keystore.properties` configuré (vérifié ignoré par Git). Je lance le build de l'APK release signé et de l'AAB release signé ; je reviens dès qu'ils sont prêts pour vérifier les signatures et l'alignement 16 Ko.

Checked task Build signed release APK and AAB

Le build signé avance bien (compilation Rust terminée, empaquetage/signature Gradle en cours). J'attends la fin pour lancer les vérifications de signature et d'alignement.

Ran verify APK/AAB signatures and 16KB zipalign

Tout est généré, compilé, signé et vérifié.

### Ce qui a été fait

1. **Keystore & configuration**
   - Keystore créé : `D:\KEYS\attendancy-chat-upload.jks` (RSA 2048, alias `upload`, validité 10 000 jours, `CN=Attendancy Chat, O=Attendancy`, mot de passe aléatoire de 24 caractères).
   - [keystore.properties](file:///c:/PROJECTS/PROJECT/PRODUCTIONS/attendancy/apps/chat/src-tauri/gen/android/keystore.properties) créé (ignoré par Git).
   - Empreinte SHA-256 du certificat : `ced1abe695b9b7673896a5947778215dccdb40f1e5de97833afb41d98678b1d4`

2. **Artefacts release signés (`aarch64` + `armv7`, `versionCode=1`, R8 actif)**
   - **APK signé** (~25 Mo) : [app-universal-release.apk](file:///c:/PROJECTS/PROJECT/PRODUCTIONS/attendancy/apps/chat/src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk)
     - `apksigner verify --print-certs` : signé par `CN=Attendancy Chat, O=Attendancy` — **OK**.
     - `zipalign -c -P 16 -v 4` : **`Verification successful`**.
     - ELF `arm64-v8a` : `LOAD` en `align 2**14` et `GNU_RELRO` aligné sur `0x8c0000` (16 Ko) — **OK**.
   - **AAB signé** (~12 Mo) : [app-universal-release.aab](file:///c:/PROJECTS/PROJECT/PRODUCTIONS/attendancy/apps/chat/src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab)
     - `jarsigner -verify` : **`jar verified.`** (avertissement normal sur certificat auto-signé).

---

### Ce qu'il te reste à faire

1. **Sauvegarder** `D:\KEYS\attendancy-chat-upload.jks` ainsi que le mot de passe présent dans [keystore.properties](file:///c:/PROJECTS/PROJECT/PRODUCTIONS/attendancy/apps/chat/src-tauri/gen/android/keystore.properties) (coffre-fort / sauvegarde externe).
2. **Tester l'APK release sur téléphone physique** :
   - Désinstaller la version debug (signature différente).
   - Installer `app-universal-release.apk` (`adb install` ou transfert direct).
   - Valider le parcours complet : ouvrir le salon, notification persistante, invité qui découvre le salon, échange de messages, retrait des récents (prouve que R8 + `proguard-lan.pro` + `usesCleartextTraffic=false` sont OK).
3. **Play Console** (sections 5 & 6 de [android-lan-Etape C.md](file:///c:/PROJECTS/PROJECT/PRODUCTIONS/attendancy/docs/tasks/android-lan-Etape%20C.md)) :
   - Déposer `app-universal-release.aab`.
   - Remplir la déclaration de service de premier plan (`specialUse`), la politique de confidentialité, « Sécurité des données », l'évaluation du contenu et le public cible.