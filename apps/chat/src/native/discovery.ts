//apps\chat\src\native\discovery.ts
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { DiscoveredRoom } from '../lan/discovery-controller'

// Écoute native des salons annoncés sur le réseau (balise UDP, voir crates/chat/relay/src/beacon.rs).
// Nom d'événement : identique côté Rust (src-tauri/src/lan.rs).
const EVENT_ROOMS = 'lan-rooms'

// Démarre l'écoute ; rend la fonction qui l'arrête. À chaque changement, la liste COMPLÈTE est
// transmise. Rejette avec `{ code, message }` si l'écoute est impossible (port UDP déjà pris...).
export async function startDiscovery(onRooms: (rooms: DiscoveredRoom[]) => void): Promise<() => void> {
  // Écouteur posé AVANT le démarrage natif : sinon la première liste pourrait se perdre
  const off = await listen<DiscoveredRoom[]>(EVENT_ROOMS, (e) => onRooms(e.payload))
  try {
    await invoke('lan_discover_start')
  } catch (e) {
    off()
    throw e
  }
  return () => {
    off()
    void invoke('lan_discover_stop').catch(() => {})
  }
}
