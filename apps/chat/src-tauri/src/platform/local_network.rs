//apps/chat/src-tauri/src/platform/local_network.rs
use serde::Serialize;

use super::capabilities::PlatformCapabilities;

/// État de l'autorisation « réseau local » du système.
/// `NotRequired` : la plateforme ne la demande pas (bureau, Android).
/// `Unknown` : elle est demandée et personne ne sait encore ce que l'utilisateur a répondu
/// (iOS ne l'expose pas directement : seule la couche native pourra le lire).
/// `Granted` / `Denied` : rendus par la couche native iOS (brique à venir, Mac requis).
#[allow(dead_code)] // `Granted` et `Denied` ne sont construits que par la couche native iOS à venir
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LocalNetworkAccess {
    NotRequired,
    Unknown,
    Granted,
    Denied,
}

/// État de départ d'une plateforme, avant toute lecture native.
pub fn local_network_access_of(capabilities: &PlatformCapabilities) -> LocalNetworkAccess {
    if capabilities.requires_local_network_permission {
        LocalNetworkAccess::Unknown
    } else {
        LocalNetworkAccess::NotRequired
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::capabilities::{capabilities_of, PlatformKind};

    #[test]
    fn le_bureau_et_android_n_ont_pas_d_autorisation_a_demander() {
        for platform in [PlatformKind::Desktop, PlatformKind::Android] {
            assert_eq!(
                local_network_access_of(&capabilities_of(platform)),
                LocalNetworkAccess::NotRequired
            );
        }
    }

    #[test]
    fn ios_commence_inconnu() {
        assert_eq!(
            local_network_access_of(&capabilities_of(PlatformKind::Ios)),
            LocalNetworkAccess::Unknown
        );
    }

    #[test]
    fn l_etat_s_ecrit_en_camel_case() {
        let ecrit = |a: LocalNetworkAccess| serde_json::to_value(a).unwrap();
        assert_eq!(ecrit(LocalNetworkAccess::NotRequired), "notRequired");
        assert_eq!(ecrit(LocalNetworkAccess::Unknown), "unknown");
        assert_eq!(ecrit(LocalNetworkAccess::Granted), "granted");
        assert_eq!(ecrit(LocalNetworkAccess::Denied), "denied");
    }
}
