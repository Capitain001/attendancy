use serde::{Deserialize, Serialize};
#[cfg(target_os = "android")]
use std::sync::Mutex;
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
    #[cfg(target_os = "android")]
    last_error: Mutex<Option<String>>,
}

impl KeepAlive {
    #[cfg(target_os = "android")]
    fn call<T: serde::de::DeserializeOwned>(&self, command: &str) -> Result<T, String> {
        self.handle
            .run_mobile_plugin(command, ())
            .map_err(|error| error.to_string())
    }

    /// Meilleur effort : un échec n'empêche pas d'héberger, l'état le dit (`running`).
    pub fn start(&self) -> Result<Option<KeepAliveStatus>, String> {
        #[cfg(target_os = "android")]
        {
            match self.call("startHosting") {
                Ok(status) => {
                    *self.last_error.lock().unwrap() = None;
                    Ok(Some(status))
                }
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    Err(error)
                }
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(None)
        }
    }

    pub fn stop(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            match self.call::<KeepAliveStatus>("stopHosting") {
                Ok(_) => {
                    *self.last_error.lock().unwrap() = None;
                    Ok(())
                }
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    Err(error)
                }
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(())
        }
    }

    /// None hors Android
    pub fn status(&self) -> Result<Option<KeepAliveStatus>, String> {
        #[cfg(target_os = "android")]
        {
            let status = match self.call::<KeepAliveStatus>("status") {
                Ok(status) => status,
                Err(error) => {
                    *self.last_error.lock().unwrap() = Some(error.clone());
                    return Err(error);
                }
            };
            if status.running {
                *self.last_error.lock().unwrap() = None;
                Ok(Some(status))
            } else if let Some(error) = self.last_error.lock().unwrap().clone() {
                Err(error)
            } else {
                Ok(Some(status))
            }
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(None)
        }
    }

    pub fn open_battery_settings(&self) -> Result<(), String> {
        #[cfg(target_os = "android")]
        {
            self.call::<serde::de::IgnoredAny>("openBatterySettings")
                .map(|_| ())
        }
        #[cfg(not(target_os = "android"))]
        {
            Ok(())
        }
    }
}

pub fn init() -> TauriPlugin<Wry> {
    Builder::<Wry>::new("lan-keepalive")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            let keepalive = KeepAlive {
                handle: api.register_android_plugin("io.attendancy.chat", "LanServicePlugin")?,
                last_error: Mutex::new(None),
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
        let s: KeepAliveStatus = serde_json::from_str(
            r#"{"running":true,"notificationsEnabled":false,"batteryOptimized":true}"#,
        )
        .unwrap();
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
