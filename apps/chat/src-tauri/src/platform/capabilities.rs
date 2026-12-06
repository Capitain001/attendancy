use serde::Serialize;

/// Plateforme d'exécution. Une valeur explicite (et non un `cfg!` dispersé) pour que les trois
/// descripteurs soient testables depuis n'importe quel poste de développement.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlatformKind {
    Desktop,
    Android,
    Ios,
}

/// Moyens de trouver un salon sur le réseau, du plus automatique au plus manuel.
/// `Beacon` = balise UDP (beacon.rs) ; `Bonjour` = annonce native (iOS, brique à venir) ;
/// `Manual` = lien, QR ou code d'appairage, toujours disponible.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiscoveryStrategy {
    Beacon,
    Bonjour,
    Manual,
}

/// Ce que la plateforme permet. Lu par l'interface au lieu de tester le système : l'interface
/// adapte ses messages et ses boutons à ces capacités, le moteur n'en dépend pas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformCapabilities {
    pub platform: PlatformKind,
    /// L'appareil peut ouvrir un salon (héberger le relais). C'est l'interrupteur unique de
    /// l'hébergement par plateforme : l'interface n'en déduit rien d'autre.
    pub can_host: bool,
    /// Le relais continue de tourner quand l'application n'est plus au premier plan
    pub can_host_in_background: bool,
    /// Un service de maintien en vie existe (`keepalive`) ; sinon ses commandes sont sans effet
    pub has_keep_alive_service: bool,
    /// Le système demande une autorisation « réseau local » avant tout accès au réseau
    pub requires_local_network_permission: bool,
    /// Stratégies de découverte disponibles, la plus automatique d'abord
    pub discovery: Vec<DiscoveryStrategy>,
}

pub fn capabilities_of(platform: PlatformKind) -> PlatformCapabilities {
    match platform {
        PlatformKind::Desktop => PlatformCapabilities {
            platform,
            can_host: true,
            can_host_in_background: true,
            has_keep_alive_service: false,
            requires_local_network_permission: false,
            discovery: vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual],
        },
        PlatformKind::Android => PlatformCapabilities {
            platform,
            can_host: true,
            can_host_in_background: true,
            has_keep_alive_service: true,
            requires_local_network_permission: false,
            discovery: vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual],
        },
        // iOS : pas de service de premier plan, autorisation réseau local obligatoire. La balise UDP
        // n'est pas annoncée tant qu'elle n'est pas validée sur appareil (entitlement multicast) ;
        // seul l'appairage manuel est garanti pour l'instant.
        PlatformKind::Ios => PlatformCapabilities {
            platform,
            // Fermé tant que l'hébergement n'est pas validé sur iPhone réel : passer à `true` ensuite
            can_host: false,
            can_host_in_background: false,
            has_keep_alive_service: false,
            requires_local_network_permission: true,
            discovery: vec![DiscoveryStrategy::Manual],
        },
    }
}

pub fn current_platform() -> PlatformKind {
    if cfg!(target_os = "android") {
        PlatformKind::Android
    } else if cfg!(target_os = "ios") {
        PlatformKind::Ios
    } else {
        PlatformKind::Desktop
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_bureau_et_android_gardent_leur_comportement_actuel() {
        for platform in [PlatformKind::Desktop, PlatformKind::Android] {
            let c = capabilities_of(platform);
            assert!(c.can_host_in_background);
            assert!(!c.requires_local_network_permission);
            assert_eq!(
                c.discovery,
                vec![DiscoveryStrategy::Beacon, DiscoveryStrategy::Manual]
            );
        }
    }

    #[test]
    fn seul_ios_ne_peut_pas_encore_heberger() {
        assert!(capabilities_of(PlatformKind::Desktop).can_host);
        assert!(capabilities_of(PlatformKind::Android).can_host);
        assert!(!capabilities_of(PlatformKind::Ios).can_host);
    }

    #[test]
    fn seul_android_a_un_service_de_maintien() {
        assert!(!capabilities_of(PlatformKind::Desktop).has_keep_alive_service);
        assert!(capabilities_of(PlatformKind::Android).has_keep_alive_service);
        assert!(!capabilities_of(PlatformKind::Ios).has_keep_alive_service);
    }

    #[test]
    fn ios_n_heberge_pas_en_arriere_plan_et_exige_l_autorisation_reseau_local() {
        let c = capabilities_of(PlatformKind::Ios);
        assert!(!c.can_host_in_background);
        assert!(c.requires_local_network_permission);
        assert_eq!(c.discovery, vec![DiscoveryStrategy::Manual]);
    }

    #[test]
    fn toute_plateforme_garde_l_appairage_manuel() {
        for platform in [
            PlatformKind::Desktop,
            PlatformKind::Android,
            PlatformKind::Ios,
        ] {
            assert!(capabilities_of(platform)
                .discovery
                .contains(&DiscoveryStrategy::Manual));
        }
    }

    #[test]
    fn les_capacites_s_ecrivent_en_camel_case_avec_des_valeurs_en_minuscules() {
        let v = serde_json::to_value(capabilities_of(PlatformKind::Ios)).unwrap();
        assert_eq!(v["platform"], "ios");
        assert_eq!(v["canHost"], false);
        assert_eq!(v["canHostInBackground"], false);
        assert_eq!(v["hasKeepAliveService"], false);
        assert_eq!(v["requiresLocalNetworkPermission"], true);
        assert_eq!(v["discovery"], serde_json::json!(["manual"]));
        assert!(
            v.get("can_host_in_background").is_none(),
            "pas de clé en snake_case"
        );
    }

    #[test]
    fn la_plateforme_courante_est_celle_de_la_compilation() {
        let expected = if cfg!(target_os = "android") {
            PlatformKind::Android
        } else if cfg!(target_os = "ios") {
            PlatformKind::Ios
        } else {
            PlatformKind::Desktop
        };
        assert_eq!(current_platform(), expected);
    }
}
