//apps/chat/src/lan/local-prefs.ts
import { getDeviceId } from '@attendancy/auth'

// Préférences locales du salon LAN : nom affiché, dernière adresse rejointe et interrupteur du
// pont. Accès à localStorage protégé : indisponible, on retombe sur les valeurs par défaut.

const NAME_KEY = 'attendancy-lan-name'
const ADDRESS_KEY = 'attendancy-lan-last-address'
const BRIDGE_KEY = 'attendancy-lan-bridge'
const MAX_NAME = 100

// Identité DÉCLARÉE du salon : toujours l'id d'APPAREIL, jamais celui du compte. Avec l'id du
// compte, deux appareils connectés au même compte se heurteraient à `author_reserved` (relais)
// et s'ignoreraient mutuellement (le moteur écarte les messages dont l'auteur est « moi »).
export type LanIdentity = { id: string; name: string }

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* indisponible */
  }
}

// Nom proposé : celui déjà choisi sur cet appareil, sinon celui du compte, sinon l'id raccourci
export function initialName(accountName: string | null | undefined): string {
  return read(NAME_KEY)?.trim() || accountName?.trim() || `Appareil ${getDeviceId().slice(0, 4)}`
}

export function resolveIdentity(name: string): LanIdentity {
  const id = getDeviceId()
  const clean = name.trim().slice(0, MAX_NAME) || `Appareil ${id.slice(0, 4)}`
  write(NAME_KEY, clean)
  return { id, name: clean }
}

export const readLastAddress = () => read(ADDRESS_KEY)
export const storeLastAddress = (address: string) => write(ADDRESS_KEY, address.trim())

// Pont activé : oui par défaut, seul un choix explicite de le couper est retenu
export const readBridgeEnabled = () => read(BRIDGE_KEY) !== 'off'
export const storeBridgeEnabled = (enabled: boolean) => write(BRIDGE_KEY, enabled ? 'on' : 'off')
