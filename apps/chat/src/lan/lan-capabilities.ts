//apps/chat/src/lan/lan-capabilities.ts
import type { PlatformCapabilities } from '../native/platform-capabilities'

// Ce que la page /lan propose, déduit des capacités de la plateforme (couche native) : aucune
// détection par navigateur. Pur : testable sur des capacités écrites à la main.

// Ce que l'hôte doit savoir pendant qu'il héberge :
// keepAlive : le salon reste ouvert en arrière-plan (service de premier plan Android) ;
// firewall : le salon tourne tant que l'application tourne, le pare-feu peut gêner (bureau) ;
// foregroundOnly : le salon s'arrête quand l'application quitte le premier plan (iOS)
export type HostingNote = 'keepAlive' | 'firewall' | 'foregroundOnly'

export type LanCapabilities = {
  canHost: boolean
  // La recherche automatique passe par la balise UDP : la stratégie `beacon` doit être disponible
  // (Bonjour s'ajoutera ici quand elle sera branchée)
  canDiscover: boolean
  // null si l'hébergement est impossible
  hostingNote: HostingNote | null
}

// Sans capacités (navigateur seul, ou lecture pas encore revenue) : rien n'est proposé
export const NO_LAN_CAPABILITIES: LanCapabilities = { canHost: false, canDiscover: false, hostingNote: null }

export const HOSTING_NOTE_TEXT: Record<HostingNote, string> = {
  keepAlive:
    "Le salon reste ouvert en arrière-plan tant qu'il n'est pas fermé. Une notification l'indique si les notifications sont autorisées.",
  firewall:
    "Si personne ne parvient à se connecter, autorisez l'application dans le pare-feu Windows (réseau privé).",
  foregroundOnly:
    "Gardez l'application au premier plan : sur iPhone et iPad, le salon s'arrête quand l'application passe en arrière-plan.",
}

export function resolveHostingNote(platform: PlatformCapabilities): HostingNote | null {
  if (!platform.canHost) return null
  if (platform.hasKeepAliveService) return 'keepAlive'
  if (platform.canHostInBackground) return 'firewall'
  return 'foregroundOnly'
}

export function resolveLanCapabilities(platform: PlatformCapabilities | null): LanCapabilities {
  if (!platform) return NO_LAN_CAPABILITIES
  return {
    canHost: platform.canHost,
    canDiscover: platform.discovery.includes('beacon'),
    hostingNote: resolveHostingNote(platform),
  }
}
