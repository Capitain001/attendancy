// src/services/class-request/cache.ts
import { CACHE } from '@/cache/server/key'

export const CLASS_REQUEST_GRAPH = {
  CLASS_REQUEST_CHANGED: (orgId: string, classId: string) => [CACHE.CLASS_REQUEST(orgId, classId)],
} as const
