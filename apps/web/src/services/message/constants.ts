//apps/web/src/services/message/constants.ts
export const MESSAGES_PAGE_SIZE = 50

// Taille de l'aperçu d'une citation : le serveur tronque, le client aussi (parent déjà chargé)
export const REPLY_PREVIEW_MAX_LENGTH = 200
export const MESSAGE_MAX_LENGTH = 4000

// Pont LAN : lecture incrémentale des messages (voir policy.ts, règle R4).
// Les durées de ce fichier sont en millisecondes.
// Une lecture rend au plus BRIDGE_PAGE_SIZE messages par canal, pour au plus BRIDGE_MAX_CHANNELS canaux.
export const BRIDGE_PAGE_SIZE = 100
export const BRIDGE_MAX_CHANNELS = 20
// Recul du curseur à chaque lecture : un message validé en retard ou une horloge d'instance
// décalée ne doivent pas être manqués. Les doublons sont écartés par id.
export const BRIDGE_OVERLAP = 30_000

// Pont LAN : signal « un message vient d'arriver », sans transporter le message.
export const BRIDGE_SIGNAL_EVENT = 'wake'
export const BRIDGE_SIGNAL_TIMEOUT = 3_000
export const bridgeTopic = (orgId: string) => `bridge:${orgId}`
