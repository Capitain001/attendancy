//packages/chat/src/volume.ts
import type { Envelope } from './types'

// Volume d'un message : taille, en OCTETS, de son enveloppe sérialisée en JSON (UTF-8).
// C'est l'ordre de grandeur de la charge utile que le pont fait transiter par Internet,
// pas les octets exacts du fil (en-têtes, compression et chiffrement du transport non comptés).
// Tous les volumes du pont (montée, descente) se cumulent en octets : l'unité se documente ici,
// pas dans les noms.
const encoder = new TextEncoder()

export const envelopeVolume = (env: Envelope): number => encoder.encode(JSON.stringify(env)).length
