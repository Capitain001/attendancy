import { invoke } from '@tauri-apps/api/core'

// Ce que la plateforme courante permet, décrit par la couche d'adaptation Rust
// (src-tauri/src/platform/capabilities.rs). L'interface lit ces capacités au lieu de tester le
// système : les différences entre bureau, Android et iOS restent dans les couches d'adaptation.
// Les noms et valeurs sont identiques côté Rust (camelCase, valeurs en minuscules).

export type PlatformKind = 'desktop' | 'android' | 'ios'

// Du plus automatique au plus manuel : `manual` (lien, QR, code) est toujours disponible
export type DiscoveryStrategy = 'beacon' | 'bonjour' | 'manual'

export type PlatformCapabilities = {
  platform: PlatformKind
  // L'appareil peut ouvrir un salon (héberger le relais)
  canHost: boolean
  // Le relais continue de tourner quand l'application n'est plus au premier plan
  canHostInBackground: boolean
  // Un service de maintien en vie existe ; sinon `tauriKeepAliveStatus` rend null
  hasKeepAliveService: boolean
  // Le système demande une autorisation « réseau local » avant tout accès au réseau
  requiresLocalNetworkPermission: boolean
  // Stratégies de découverte disponibles, la plus automatique d'abord
  discovery: DiscoveryStrategy[]
}

// Constante pour la vie du processus : à lire une fois
export const tauriPlatformCapabilities = () => invoke<PlatformCapabilities>('lan_platform_capabilities')

// Autorisation « réseau local » : `notRequired` hors iOS ; `unknown` sur iOS tant que la couche
// native ne la lit pas ; `granted` / `denied` quand elle la rend (brique native à venir).
// Peut changer en cours de vie : à relire au retour au premier plan.
export type LocalNetworkAccess = 'notRequired' | 'unknown' | 'granted' | 'denied'

export const tauriLocalNetworkAccess = () => invoke<LocalNetworkAccess>('lan_local_network_access')
