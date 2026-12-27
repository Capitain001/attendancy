"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getCourseReminderPreferenceAction,
  updateCourseReminderPreferenceAction,
} from "@/services/notification";

const QUERY_KEY = ["notification", "course-reminder"] as const;

export function useCourseReminderPreference() {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => getCourseReminderPreferenceAction(),
  });

  const { mutate, isPending } = useMutation({
    mutationFn: async (courseReminderDelay: number | null) => {
      const result = await updateCourseReminderPreferenceAction({
        courseReminderDelay: courseReminderDelay as 15 | null,
      });
      if (result.error) throw new Error(result.error);
      return result;
    },
    onSuccess: (result) => queryClient.setQueryData(QUERY_KEY, result),
    onError: (error) => toast.error(error.message),
  });

  // undefined : en cours de chargement, ou utilisateur sans ce réglage
  return { delay: data?.data?.courseReminderDelay, update: mutate, isPending };
}
