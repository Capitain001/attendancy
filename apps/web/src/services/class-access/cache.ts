// src/services/class-access/cache.ts
import { CACHE } from '@/cache/server/key'

export const CLASS_ACCESS_GRAPH = {
  CLASS_ACCESS_CHANGED: (orgId: string, classId: string) => [CACHE.CLASS_ACCESS(orgId, classId)],
} as const
