// src/hooks/data/teachers/useTeachers.ts
"use client";
// src/hooks/data/teachers/useTeachers.ts


import { useCallback } from "react";
import { useEntity } from "@/hooks/entity/useEntity";
import { getTeachersAction } from "@/services/teacher/actions";
import type { GetTeacherItem } from "@/services/teacher/types";

/**
 * Hook pour récupérer les teachers d'une organisation
 *
 * @example
 * ```tsx
 * const { data, loading, error, refetch } = useTeachers({
 *   status: "ACTIVE"
 * });
 * ```
 */
export function useTeachers({
  status,
  staleTime,
  enabled = true,
}: {
  status?: "ACTIVE" | "INACTIVE";
  staleTime?: number;
  enabled?: boolean;
}) {
  const fetchFn = useCallback(async () => {
    const response = await getTeachersAction();

    if ("error" in response) {
      throw new Error(response.error);
    }
    return response.data || [];
  }, [status]);

  const entityName = `teachers-${status}`;

  const entity = useEntity<GetTeacherItem>({
    entityName,
    fetchFn,
    enabled,
    staleTime,
    revalidateMode: "invalidate",
  });

  return {
    ...entity,
  };
}
