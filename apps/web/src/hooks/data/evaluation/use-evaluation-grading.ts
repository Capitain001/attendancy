"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";
import { toast } from "@/lib/toast/custom-toast";
import { getEvaluationDetailAction } from "@/services/evaluation/actions";
import { upsertGradesAction } from "@/services/grade/actions";
import type { GradeEntryInput } from "@/services/grade/validation";

export function useEvaluationGrading(evaluationId: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: CACHE_KEYS.EVALUATIONS.DETAIL(evaluationId),
    queryFn: async () => {
      const res = await getEvaluationDetailAction(evaluationId);
      if (!res.data) throw new Error(res.error ?? "Évaluation introuvable.");
      return res.data;
    },
    staleTime: CACHE_TIME.SHORT,
  });

  const mutation = useMutation({
    mutationFn: async (grades: GradeEntryInput[]) => {
      const res = await upsertGradesAction({ evaluationId, data: { grades } });
      if (!res.data) throw new Error(res.error);
    },
    onSuccess: () => toast.success("Notes enregistrées.", "evaluation-grades"),
    onError: (error: Error) => toast.error(error.message, "evaluation-grades"),
    // Attendu : les brouillons ne sont vidés qu'une fois les données relues
    onSettled: () => queryClient.invalidateQueries({ queryKey: CACHE_KEYS.EVALUATIONS.ALL }),
  });

  return {
    evaluation: query.data,
    error: query.data === undefined ? query.error?.message : undefined,
    refetch: query.refetch,
    saveGrades: mutation.mutateAsync,
    isSaving: mutation.isPending,
  };
}
