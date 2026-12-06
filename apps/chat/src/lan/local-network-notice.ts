//apps/chat/src/lan/local-network-notice.ts
import type { LocalNetworkAccess } from '../native/platform-capabilities'

// Avis sur l'autorisation « réseau local » (iOS). Pur : le texte dépend seulement de l'état,
// sans rien déduire d'une connexion qui échoue (un hôte éteint et un refus d'autorisation se
// ressemblent côté réseau).

export type LocalNetworkNoticeContent = {
  // info : à lire ; error : l'utilisateur doit agir
  tone: 'info' | 'error'
  text: string
}

const SETTINGS_PATH = 'Réglages > Attendancy Chat > Réseau local'

export function describeLocalNetworkNotice(access: LocalNetworkAccess): LocalNetworkNoticeContent | null {
  switch (access) {
    case 'notRequired':
    case 'granted':
      return null
    case 'unknown':
      return {
        tone: 'info',
        text: `Sur iPhone et iPad, l'application demande l'accès au réseau local à la première recherche. Si vous l'avez refusé, aucun salon n'est trouvé : autorisez-le dans ${SETTINGS_PATH}.`,
      }
    case 'denied':
      return {
        tone: 'error',
        text: `L'accès au réseau local est refusé : l'application ne peut ni trouver ni rejoindre un salon. Autorisez-le dans ${SETTINGS_PATH}, puis revenez ici.`,
      }
  }
}
