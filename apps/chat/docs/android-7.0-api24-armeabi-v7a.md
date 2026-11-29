# Build Android 7.0 (API 24) — `armeabi-v7a` (`armv7`)

Note technique pour compiler et installer `apps/chat` sur un ancien appareil **Android 7.0 (API 24, `armeabi-v7a`)** — testé sur `idino IMACplus` — sans modifier durablement la configuration des builds pour les appareils Android récents (8.0+).

## Diagnostic

1. **Architecture** : `armeabi-v7a` → cible Tauri `--target armv7`.
2. **Crash au démarrage sur Android 7.0 (API 24)** :
   ```text
   java.lang.NoClassDefFoundError: Failed resolution of: Ljava/lang/BootstrapMethodError;
       at com.fasterxml.jackson.databind.util.ExceptionUtil.isFatal(ExceptionUtil.java:51)
       at app.tauri.plugin.PluginManager.<clinit>(PluginManager.kt:53)
   ```
   - `tauri-android` résout `com.fasterxml.jackson.core:jackson-databind:2.15.3`.
   - Cette version référence `java.lang.BootstrapMethodError`, introduit uniquement dans **Android 8.0 (API 26)**.

## Procédure temporaire

### 1. Forcer Jackson `2.13.5` dans Gradle

Dans `apps/chat/src-tauri/gen/android/app/build.gradle.kts`, ajouter temporairement à la fin du fichier (après `apply(from = "tauri.build.gradle.kts")`) :

```kotlin
configurations.all {
    resolutionStrategy.eachDependency {
        if (requested.group == "com.fasterxml.jackson" ||
            requested.group == "com.fasterxml.jackson.core" ||
            requested.group == "com.fasterxml.jackson.datatype"
        ) {
            useVersion("2.13.5")
        }
    }
}
```

### 2. Compiler l'APK debug ciblé `armv7`

Le mode `--debug` désactive R8/minification, active `usesCleartextTraffic = "true"` (utile pour `ws://` en LAN) et signe automatiquement l'APK avec la clé debug :

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target\attendancy"
bun --cwd apps/chat tauri android build --apk --debug --target armv7
```

APK généré :
`apps/chat/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`

### 3. Installer et vérifier via `adb`

```powershell
D:\ANDROID\platform-tools\adb.exe install -r C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri\gen\android\app\build\outputs\apk\universal\debug\app-universal-debug.apk
D:\ANDROID\platform-tools\adb.exe logcat -c
D:\ANDROID\platform-tools\adb.exe shell am start -n io.attendancy.chat/.MainActivity
```

Vérifier que le processus reste actif et sans crash :

```powershell
D:\ANDROID\platform-tools\adb.exe shell ps | Select-String "attendancy"
D:\ANDROID\platform-tools\adb.exe logcat -d -v time | Select-String -Pattern "attendancy|FATAL|AndroidRuntime"
```

### 4. Conserver le fix dans `build.gradle.kts` (permanent)

Le bloc `configurations.all { ... }` doit **rester** dans `apps/chat/src-tauri/gen/android/app/build.gradle.kts`. Jackson `2.13.5` est compatible avec Android 8.0+ — ce fix ne casse pas les builds sur appareils récents.

## Rappel (si build `release` signé manuellement)

Un build sans `--debug` produit `app-universal-release-unsigned.apk`. Pour le signer avec le keystore debug local :

```powershell
$bt = "D:\ANDROID\build-tools\36.0.0"
$dir = "C:\PROJECTS\PROJECT\PRODUCTIONS\attendancy\apps\chat\src-tauri\gen\android\app\build\outputs\apk\universal\release"
& "$bt\zipalign.exe" -f -p 4 "$dir\app-universal-release-unsigned.apk" "$dir\app-universal-release-aligned.apk"
& "$bt\apksigner.bat" sign --ks "$env:USERPROFILE\.android\debug.keystore" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$dir\app-universal-release-signed.apk" "$dir\app-universal-release-aligned.apk"
Remove-Item "$dir\app-universal-release-aligned.apk"
```
