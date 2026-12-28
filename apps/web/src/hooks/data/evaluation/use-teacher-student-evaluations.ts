// src/hooks/data/evaluation/use-teacher-student-evaluations.ts
"use client";

import { useQuery } from "@tanstack/react-query";

import { getTeacherStudentEvaluationsAction } from "@/services/evaluation/actions";
import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";

export function useTeacherStudentEvaluations(
  enrollmentId: string,
  classId: string,
  options?: { enabled?: boolean },
) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: CACHE_KEYS.EVALUATIONS.TEACHER_STUDENT(classId, enrollmentId),
    queryFn: async () => {
      const res = await getTeacherStudentEvaluationsAction({ enrollmentId, classId });
      if ("error" in res) throw new Error(res.error);
      return res.data;
    },
    staleTime: CACHE_TIME.SHORT,
    enabled: options?.enabled,
  });

  return {
    rows: data ?? [],
    isPending,
    // Un rafraîchissement raté ne doit pas masquer des données déjà chargées
    error: data === undefined && error instanceof Error ? error.message : null,
    refetch,
  };
}
