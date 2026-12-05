//apps/chat/src/lan/bridge.ts
import { createBridgeDown, type BridgeDown } from '@attendancy/chat'
import { isInternetEnabled, subscribeInternet } from '@attendancy/cache'
import { getBridgeMessagesAction } from '@/services/message/actions'
import { MESSAGE } from '@/services/message/policy'
import { tauriHostRelayed } from '../native/host'
import { toOutcomes, type BridgeCursor } from './bridge-map'

// Pont LAN, sens descendant : branche le moteur générique (packages/chat) sur le serveur central
// (getBridgeMessagesAction) et sur le relais de l'hôte (lan_host_post_relayed).
// Store hors React, comme session.ts : un seul pont à la fois.
//
// Le pont suit la vie du relais d'une séance /local (voir LocalHostProvider). Le salon autonome
// /lan est exclu : pas de compte, donc rien à lire sur le serveur.
// Il s'arrête de lui-même quand Internet est désactivé, et reprend quand il revient.
// L'activation par l'utilisateur et le compteur de volume viennent à l'étape suivante.

let current: BridgeDown | null = null

// `channels` : relue à chaque cycle (les canaux de l'hôte). Rend la fonction d'arrêt.
export function startBridge(channels: () => string[]): () => void {
  current?.stop()
  const bridge = createBridgeDown<BridgeCursor>({
    channels,
    fetch: async (requests) => {
      const res = await getBridgeMessagesAction({
        channels: requests.map(({ channelId, cursor }) => ({ channelId, cursor })),
      })
      // Lot refusé en bloc (session expirée...) : la lecture entière échoue, nouvel essai plus tard
      if (!('data' in res) || !res.data) throw new Error('error' in res ? res.error : 'Réponse vide')
      return toOutcomes(res.data, MESSAGE.ERRORS.NOT_MEMBER.code)
    },
    post: tauriHostRelayed.postRelayed,
    internet: { enabled: isInternetEnabled, subscribe: subscribeInternet },
    onEvent: (e) => {
      if (e.kind === 'fetch_failed' || e.kind === 'channel_failed' || e.kind === 'stopped') {
        console.warn('Pont LAN :', e)
      }
    },
  })
  current = bridge
  bridge.start()
  return () => {
    bridge.stop()
    if (current === bridge) current = null
  }
}
