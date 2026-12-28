// src/hooks/data/courses/use-teacher-class-courses.ts
"use client";

import { useQuery } from "@tanstack/react-query";

import { getTeacherCoursesAction } from "@/services/course-teacher/actions";
import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";

export function useTeacherClassCourses(
  classId: string,
  options?: { enabled?: boolean },
) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: CACHE_KEYS.COURSES.TEACHER_CLASS(classId),
    queryFn: async () => {
      const res = await getTeacherCoursesAction({ classId });
      if ("error" in res) throw new Error(res.error);
      return res.data;
    },
    staleTime: CACHE_TIME.LONG,
    enabled: options?.enabled,
  });

  return {
    courses: data ?? [],
    isPending,
    error: error instanceof Error ? error.message : null,
    refetch,
  };
}
