//apps\chat\src\lan\constants.ts
// Salon LAN public : une seule room, ouverte à tout appareil du réseau qui connaît l'adresse
// de l'hôte. Valeurs fixes : ni lien, ni jeton à échanger. L'identité des participants reste
// DÉCLARÉE (non vérifiée), comme partout dans le LAN.

// UUID : le relais et la validation des enveloppes l'exigent
export const ROOM_ID = '6f1c0f8e-5a2d-4c7b-9a3e-2d8b7e4f1a90'
export const ROOM_TOKEN = 'lan-public-room'
// Identifie le relais du salon : distingue un relais ouvert ici d'une séance ouverte depuis /local
export const ROOM_SESSION_ID = 'b3d6a1c2-7e49-4f05-8a1b-5c9e0d2f6a37'
// Port fixe : l'invité n'a que l'adresse à saisir
export const ROOM_PORT = 47800
