// src/hooks/data/student-enrollments/useClassEnrollments.ts
//apps\web\src\hooks\data\student-enrollments\useClassEnrollments.ts
"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { getStudentsEnrollmentsAction } from "@/services/student-enrollment";
import { CACHE_KEYS, QUERY_PRESETS } from "@/config/client_cache";

/** Inscriptions ACTIVES d'une classe (endedAt = null, défaut côté serveur). */
export function useClassEnrollments(classId: string) {
  const {
    data: response,
    isLoading,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: CACHE_KEYS.STUDENT_ENROLLMENTS.BY_CLASS(classId),
    queryFn: () => getStudentsEnrollmentsAction({ classId }),
    enabled: !!classId,
    ...QUERY_PRESETS.RETAINED,
  });

  const enrollments = useMemo(() => response?.data ?? [], [response]);
  const error =
    response?.error ??
    (queryError == null
      ? undefined
      : queryError instanceof Error
        ? queryError.message
        : "Impossible de charger les étudiants.");

  return { enrollments, isLoading, error, refetch };
}
