// src/services/grade/cache.ts
import { CACHE } from "@/cache/server/key";

// Les notes sont lues avec leur évaluation : ce sont ses tags qu'il faut invalider.
export const GRADE_GRAPH = {
  GRADES_SAVED: (orgId: string, evaluationId: string) => [
    CACHE.EVALUATION(orgId),
    CACHE.EVALUATION(orgId, evaluationId),
  ],
} as const;
