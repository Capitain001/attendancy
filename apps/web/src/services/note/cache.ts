// src/services/note/cache.ts
import { CACHE } from "@/cache/server/key";

// Les notes sont privées : le tag est posé par auteur
export const NOTE_GRAPH = {
  NOTE_CHANGED: (orgId: string, userId: string) => [CACHE.NOTE(orgId, userId)],
} as const;
