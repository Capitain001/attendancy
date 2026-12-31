// src/services/class-access/server.ts
import 'server-only'

// Seule la lecture du scan est exposée aux autres modules serveur (class-join).
export { getClassAccessByCode } from './database'
