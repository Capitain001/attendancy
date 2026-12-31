// src/services/class-code/cache.ts
import { CACHE } from '@/cache/server/key'

export const CLASS_CODE_GRAPH = {
  CLASS_CODE_CHANGED: (orgId: string, classId: string) => [CACHE.CLASS_CODE(orgId, classId)],
} as const
