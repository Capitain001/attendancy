Étape B ci-dessous. Je n'ai rien compilé ni lancé.

## Ce que tes résultats prouvent, et ce qu'ils ne prouvent pas

- **Prouvé** : le relais, la balise et `getifaddrs` fonctionnent sur Android, et l'hébergement au premier plan tient. Ce sont les grandes inconnues, et elles sont levées. Le repli des adresses par `ConnectivityManager` n'est donc pas nécessaire.
- **Pas prouvé** : ton appareil est en Android 7.0, le cas le **moins** restrictif. Les limites d'exécution en arrière-plan arrivent avec Android 8, les règles des services de premier plan avec 10 à 14, la permission de notification avec 13. Deux minutes écran éteint ne déclenchent pas non plus le mode Doze, qui demande en général bien plus longtemps d'inactivité (supposé). Le service d'étape B se justifie surtout sur les Android récents : il faudra **au moins un appareil en Android 13 à 15** pour l'essayer.

## Changement par rapport à ce que j'avais proposé

J'avais recommandé un crate de plugin dédié. Je passe à un plugin **local à l'app** : le Kotlin va dans `gen/android` (où tu as déjà tes modifications : `MainActivity.kt`, correctif Jackson) et le plugin Tauri est défini dans l'app. Cela évite le lien Gradle, les fichiers de permissions et un nouveau membre du workspace. Mon argument sur la régénération de `gen/` était plus faible que je ne l'avais dit.

La documentation Tauri confirme les briques utilisées : une classe Kotlin qui étend `Plugin` avec `@TauriPlugin`, des méthodes `@Command`, et côté Rust `register_android_plugin` puis `run_mobile_plugin`. En revanche, qu'une classe **de l'app** (et pas d'un crate) soit retrouvée par ce chemin est **supposé** : si `register_android_plugin` échoue au lancement, je bascule vers le crate dédié.

Hors périmètre ici : la demande d'accès au réseau local (rien à appeler tant que `targetSdk` reste 36) et un verrou multicast côté invité (la découverte a fonctionné sans).

## 1. Kotlin : le service

```kotlin
//apps\chat\src-tauri\gen\android\app\src\main\java\io\attendancy\chat\LanHostService.kt
package io.attendancy.chat

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat

// Service de premier plan : il ne fait rien lui-même. Le relais tourne en Rust dans le même
// processus ; ce service le garde en vie (priorité du processus) et tient les verrous réveil,
// Wi-Fi et multicast tant que le salon est ouvert.
class LanHostService : Service() {
    companion object {
        private const val CHANNEL_ID = "lan-host"
        private const val NOTIFICATION_ID = 4780

        @Volatile
        var running = false
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var multicastLock: WifiManager.MulticastLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notification = buildNotification()
        // Le type n'existe qu'à partir d'Android 14 ; avant, il est ignoré
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        acquireLocks()
        running = true
        // Pas de redémarrage automatique : le relais est dans le processus, il disparaît avec lui
        return START_NOT_STICKY
    }

    // Application retirée des récents : le relais vit dans le processus, on l'arrête avec lui
    // (sinon il resterait ouvert et annoncé sans interface)
    override fun onTaskRemoved(rootIntent: Intent?) {
        stopSelf()
        android.os.Process.killProcess(android.os.Process.myPid())
    }

    override fun onDestroy() {
        releaseLocks()
        running = false
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun buildNotification(): Notification {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel(CHANNEL_ID, "Salon local", NotificationManager.IMPORTANCE_LOW)
            channel.setShowBadge(false)
            manager.createNotificationChannel(channel)
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: Intent(this, MainActivity::class.java)
        val open = PendingIntent.getActivity(
            this,
            0,
            launch,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_lan)
            .setContentTitle("Salon local ouvert")
            .setContentText("Les appareils du réseau peuvent s'y connecter.")
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    @Suppress("DEPRECATION")
    private fun acquireLocks() {
        if (wakeLock?.isHeld == true) return
        runCatching {
            val power = applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "attendancy:lan-host").apply {
                setReferenceCounted(false)
                acquire()
            }
        }
        runCatching {
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            // Le mode exact est à valider à l'essai écran éteint : il varie selon la version d'Android
            val mode = if (Build.VERSION.SDK_INT >= 29) {
                WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            } else {
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            }
            wifiLock = wifi.createWifiLock(mode, "attendancy:lan-host").apply {
                setReferenceCounted(false)
                acquire()
            }
            multicastLock = wifi.createMulticastLock("attendancy:lan-host").apply {
                setReferenceCounted(false)
                acquire()
            }
        }
    }

    private fun releaseLocks() {
        runCatching { if (wakeLock?.isHeld == true) wakeLock?.release() }
        runCatching { if (wifiLock?.isHeld == true) wifiLock?.release() }
        runCatching { if (multicastLock?.isHeld == true) multicastLock?.release() }
        wakeLock = null
        wifiLock = null
        multicastLock = null
    }
}
```

## 2. Kotlin : le plugin

```kotlin
//apps\chat\src-tauri\gen\android\app\src\main\java\io\attendancy\chat\LanServicePlugin.kt
package io.attendancy.chat

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

// Commandes appelées depuis Rust (lan_host_start / lan_host_stop et l'état affiché à l'écran).
@TauriPlugin
class LanServicePlugin(private val activity: Activity) : Plugin(activity) {

    private fun snapshot(running: Boolean): JSObject {
        val power = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
        val result = JSObject()
        result.put("running", running)
        result.put("notificationsEnabled", NotificationManagerCompat.from(activity).areNotificationsEnabled())
        result.put("batteryOptimized", !power.isIgnoringBatteryOptimizations(activity.packageName))
        return result
    }

    @Command
    fun startHosting(invoke: Invoke) {
        try {
            // Android 13+ : demande non bloquante. Refusée, le service tourne quand même, sans
            // notification visible ; l'état est relu par `status`.
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                activity.runOnUiThread {
                    ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4780)
                }
            }
            ContextCompat.startForegroundService(activity, Intent(activity, LanHostService::class.java))
            invoke.resolve(snapshot(true))
        } catch (e: Exception) {
            invoke.reject(e.message ?: "service_start_failed")
        }
    }

    @Command
    fun stopHosting(invoke: Invoke) {
        activity.stopService(Intent(activity, LanHostService::class.java))
        invoke.resolve(snapshot(false))
    }

    @Command
    fun status(invoke: Invoke) {
        invoke.resolve(snapshot(LanHostService.running))
    }

    // Liste des applications exemptées de l'optimisation de batterie : aucune permission spéciale
    @Command
    fun openBatterySettings(invoke: Invoke) {
        try {
            val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
            invoke.resolve(JSObject())
        } catch (e: Exception) {
            invoke.reject(e.message ?: "settings_unavailable")
        }
    }
}
```

## 3. Ressources, manifeste et règles de compilation

```xml
<!-- apps\chat\src-tauri\gen\android\app\src\main\res\drawable\ic_stat_lan.xml -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M1,9l2,2c4.97,-4.97 13.03,-4.97 18,0l2,-2C16.93,2.93 7.08,2.93 1,9zM9,17l3,3 3,-3c-1.65,-1.66 -4.34,-1.66 -6,0zM5,13l2,2c2.76,-2.76 7.28,-2.76 10,0l2,-2C15.14,9.14 8.87,9.14 5,13z" />
</vector>
```

```xml
<!-- apps\chat\src-tauri\gen\android\app\src\main\AndroidManifest.xml -->
<!-- 1) après la permission INTERNET existante : -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />

<!-- 2) dans <application>, après </activity> : -->
        <service
            android:name=".LanHostService"
            android:exported="false"
            android:foregroundServiceType="specialUse"
            android:stopWithTask="false">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="Hosts an offline local-network chat relay (WebSocket server) that nearby devices on the same Wi-Fi connect to without Internet" />
        </service>
```

```
# apps\chat\src-tauri\gen\android\app\proguard-lan.pro
# Le plugin n'est référencé que par son nom depuis Rust (JNI) : R8 le supprimerait en release
-keep class io.attendancy.chat.LanServicePlugin { *; }
-keep class io.attendancy.chat.LanHostService { *; }
```

Le `build.gradle.kts` inclut déjà tous les `*.pro` du dossier `app` (`fileTree(".") { include("**/*.pro") }`), donc ce fichier est pris sans autre modification.

## 4. Rust : le pont vers Kotlin

```rust
//apps\chat\src-tauri\src\keepalive.rs
use serde::{Deserialize, Serialize};
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Wry};

/// État du service de maintien (Android). Les champs absents valent `false`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KeepAliveStatus {
    pub running: bool,
    pub notifications_enabled: bool,
    pub battery_optimized: bool,
}

/// Service de premier plan Android qui garde le relais en vie. Sur bureau : sans effet.
pub struct KeepAlive {
    #[cfg(target_os = "android")]
    handle: tauri::plugin::PluginHandle<Wry>,
}

impl KeepAlive {
    #[cfg(target_os = "android")]
    fn call(&self, command: &str) -> Option<KeepAliveStatus> {
        // Appel bloquant, bref (démarrage d'un service) : sans conséquence dans une commande async
        self.handle.run_mobile_plugin::<KeepAliveStatus>(command, ()).ok()
    }

    /// Meilleur effort : un échec n'empêche pas d'héberger, l'état le dit (`running`).
    pub fn start(&self) -> Option<KeepAliveStatus> {
        #[cfg(target_os = "android")]
        {
            self.call("startHosting")
        }
        #[cfg(not(target_os = "android"))]
        {
            None
        }
    }

    pub fn stop(&self) {
        #[cfg(target_os = "android")]
        {
            let _ = self.call("stopHosting");
        }
    }

    /// None hors Android
    pub fn status(&self) -> Option<KeepAliveStatus> {
        #[cfg(target_os = "android")]
        {
            self.call("status")
        }
        #[cfg(not(target_os = "android"))]
        {
            None
        }
    }

    pub fn open_battery_settings(&self) {
        #[cfg(target_os = "android")]
        {
            let _ = self.call("openBatterySettings");
        }
    }
}

pub fn init() -> TauriPlugin<Wry> {
    Builder::<Wry>::new("lan-keepalive")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let keepalive = KeepAlive {
                handle: api.register_android_plugin("io.attendancy.chat", "LanServicePlugin")?,
            };
            #[cfg(not(target_os = "android"))]
            let keepalive = {
                let _ = &api;
                KeepAlive {}
            };
            app.manage(keepalive);
            Ok(())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_etat_lit_les_cles_en_camel_case_et_tolere_les_champs_absents() {
        let s: KeepAliveStatus =
            serde_json::from_str(r#"{"running":true,"notificationsEnabled":false,"batteryOptimized":true}"#).unwrap();
        assert!(s.running && !s.notifications_enabled && s.battery_optimized);

        let vide: KeepAliveStatus = serde_json::from_str("{}").unwrap();
        assert!(!vide.running && !vide.notifications_enabled && !vide.battery_optimized);
    }

    #[test]
    fn l_etat_s_ecrit_en_camel_case() {
        let v = serde_json::to_value(KeepAliveStatus::default()).unwrap();
        assert!(v.get("notificationsEnabled").is_some());
        assert!(v.get("notifications_enabled").is_none());
    }
}
```

```rust
//apps\chat\src-tauri\src\lib.rs
mod keepalive;
mod lan;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Client WebSocket natif du LAN (adaptateur createTauriWebSocketCtor côté interface)
        .plugin(tauri_plugin_websocket::init())
        // Service de premier plan Android qui garde le relais en vie (sans effet sur bureau)
        .plugin(keepalive::init())
        .manage(lan::LanState::default())
        .invoke_handler(tauri::generate_handler![
            lan::lan_host_start,
            lan::lan_host_stop,
            lan::lan_host_current,
            lan::lan_host_post,
            lan::lan_host_snapshot,
            lan::lan_host_peers,
            lan::lan_discover_start,
            lan::lan_discover_stop,
            lan::lan_keepalive_status,
            lan::lan_open_battery_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Attendancy Chat");
}
```

```rust
//apps\chat\src-tauri\src\lan.rs
// 1) imports : ajouter
use crate::keepalive::{KeepAlive, KeepAliveStatus};

// 2) lan_host_start : nouvelle signature (le service démarre AVANT le relais, depuis le premier plan)
pub async fn lan_host_start(
    app: AppHandle,
    state: State<'_, LanState>,
    keepalive: State<'_, KeepAlive>,
    mut options: StartArgs,
) -> Result<StartInfo, LanError> {

// 3) remplacer la ligne `let running = state.service.start(options.into()).await?;` par :
    keepalive.start();
    let running = match state.service.start(options.into()).await {
        Ok(running) => running,
        Err(e) => {
            // Le relais n'a pas démarré : on ne garde pas un service et une notification pour rien
            keepalive.stop();
            return Err(e.into());
        }
    };

// 4) lan_host_stop : nouvelle signature et arrêt du service APRÈS celui du relais
pub async fn lan_host_stop(
    state: State<'_, LanState>,
    keepalive: State<'_, KeepAlive>,
) -> Result<(), LanError> {
    state.service.stop().await;
    if let Some(session) = state.session.lock().unwrap().take() {
        session.stop_tasks();
    }
    keepalive.stop();
    Ok(())
}

// 5) nouvelles commandes, avant `lan_discover_start` :
/// État du service de maintien (Android) ; null sur bureau.
#[tauri::command]
pub fn lan_keepalive_status(keepalive: State<'_, KeepAlive>) -> Option<KeepAliveStatus> {
    keepalive.status()
}

/// Ouvre la liste des applications exemptées de l'optimisation de batterie (Android).
#[tauri::command]
pub fn lan_open_battery_settings(keepalive: State<'_, KeepAlive>) {
    keepalive.open_battery_settings()
}
```

## 5. Interface

```ts
//apps\chat\src\native\keepalive.ts
import { invoke } from '@tauri-apps/api/core'

// Service de maintien Android (voir src-tauri/src/keepalive.rs). Rend null hors Android.
export type KeepAliveStatus = { running: boolean; notificationsEnabled: boolean; batteryOptimized: boolean }

export const tauriKeepAliveStatus = () => invoke<KeepAliveStatus | null>('lan_keepalive_status')
export const tauriOpenBatterySettings = () => invoke<void>('lan_open_battery_settings')
```

```tsx
//apps\chat\src\lan\LanPage.tsx
// 1) import
import { tauriKeepAliveStatus, tauriOpenBatterySettings, type KeepAliveStatus } from '../native/keepalive'

// 2) dans Controls, branche hôte actif : remplacer le paragraphe Android de l'étape A par
              {isAndroid ? (
                <>
                  <p className={cn(typography.xsmall, 'text-foreground/60')}>
                    Le salon reste ouvert en arrière-plan tant qu&apos;il n&apos;est pas fermé (une notification
                    l&apos;indique).
                  </p>
                  <KeepAliveNotice />
                </>
              ) : (
                /* paragraphe pare-feu Windows inchangé */
              )}

// 3) nouveau composant, en bas du fichier
// État du service Android : relu à l'ouverture et à chaque retour au premier plan (l'utilisateur
// revient des réglages). Null hors Android : rien ne s'affiche.
function KeepAliveNotice() {
  const [status, setStatus] = useState<KeepAliveStatus | null>(null)

  useEffect(() => {
    const refresh = () => void tauriKeepAliveStatus().then(setStatus).catch(() => {})
    refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  if (!status) return null
  return (
    <>
      {!status.running && (
        <p role="alert" className={cn(typography.xsmall, 'text-destructive')}>
          Le maintien en arrière-plan n&apos;a pas démarré : gardez l&apos;application ouverte au premier plan.
        </p>
      )}
      {status.running && !status.notificationsEnabled && (
        <p className={cn(typography.xsmall, 'text-foreground/60')}>
          Notifications refusées : le salon reste ouvert, mais sans notification visible. Autorisez-les dans les
          réglages du téléphone pour voir son état.
        </p>
      )}
      {status.running && status.batteryOptimized && (
        <div className="flex flex-col gap-2">
          <p className={cn(typography.xsmall, 'text-foreground/60')}>
            Pour que le salon tienne écran éteint longtemps, retirez l&apos;optimisation de batterie de cette
            application.
          </p>
          <button
            type="button"
            onClick={() => void tauriOpenBatterySettings()}
            className={cn(button.secondary, 'self-start')}
          >
            Réglages de la batterie
          </button>
        </div>
      )}
    </>
  )
}
```

## Ce que tu dois tester (je ne lance rien)

Le build est le même que pour l'étape A. Compilation de l'API Kotlin et du câblage Rust : **à vérifier**, rien n'a été compilé. Si `register_android_plugin` échoue au lancement, envoie-moi le message : c'est le point que je ne peux pas garantir.

1. Sur ton Android 7 : « Ouvrir le salon » affiche une notification « Salon local ouvert » ; « Fermer le salon » la retire.
2. **Retirer l'application des récents** : le salon disparaît de la liste d'un invité en quelques secondes (la balise s'arrête) et le port est libéré.
3. Sur un **Android 13 à 15** (si tu en as un) : la demande de notification apparaît ; un refus laisse le salon ouvert avec le message correspondant ; l'écran éteint 30 minutes ou plus, appareil débranché : les invités restent-ils connectés ? Rapporte aussi si les réglages de batterie changent le résultat.
4. Le bouton « Réglages de la batterie » ouvre bien la liste système.

## Rappels pour l'étape C

Option de l'éditeur de liens pour les pages de 16 Ko, AAB, et déclaration `specialUse` dans la Play Console avec le texte de la propriété ci-dessus. Une réserve à noter : le verrou de réveil est tenu pendant toute la durée du salon. Play surveille les verrous tenus trop longtemps en arrière-plan (supposé, à vérifier à la soumission), ce qui peut peser sur les métriques de qualité, sans bloquer la publication.