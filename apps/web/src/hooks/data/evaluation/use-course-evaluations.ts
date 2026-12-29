"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";
import { toast } from "@/lib/toast/custom-toast";
import {
  createEvaluationAction,
  deleteEvaluationAction,
  getCourseEvaluationsAction,
  updateEvaluationAction,
} from "@/services/evaluation/actions";
import type {
  CreateEvaluationInput,
  DeleteEvaluationInput,
  UpdateEvaluationInput,
} from "@/services/evaluation/validation";

export function useCourseEvaluations(courseId: string) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: CACHE_KEYS.EVALUATIONS.ALL });
  const onError = (error: Error) => toast.error(error.message, "evaluation");

  const query = useQuery({
    queryKey: CACHE_KEYS.EVALUATIONS.BY_COURSE(courseId),
    queryFn: async () => {
      const res = await getCourseEvaluationsAction(courseId);
      if (!res.data) throw new Error(res.error);
      return { evaluations: res.data, isLocked: "isLocked" in res ? res.isLocked : false };
    },
    staleTime: CACHE_TIME.SHORT,
  });

  const save = useMutation({
    mutationFn: async (input: CreateEvaluationInput | UpdateEvaluationInput) => {
      const res =
        "evaluationId" in input
          ? await updateEvaluationAction(input)
          : await createEvaluationAction(input);
      if (!res.data) throw new Error(res.error);
    },
    onSuccess: () => toast.success("Évaluation enregistrée.", "evaluation"),
    onError,
    onSettled: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (input: DeleteEvaluationInput) => {
      const res = await deleteEvaluationAction(input);
      if (!res.data) throw new Error(res.error);
    },
    onSuccess: () => toast.success("Évaluation supprimée.", "evaluation"),
    onError,
    onSettled: invalidate,
  });

  return {
    evaluations: query.data?.evaluations,
    isLocked: query.data?.isLocked ?? false,
    error: query.data === undefined ? query.error?.message : undefined,
    refetch: query.refetch,
    save: save.mutateAsync,
    isSaving: save.isPending,
    remove: remove.mutate,
  };
}
