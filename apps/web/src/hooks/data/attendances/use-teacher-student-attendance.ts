// src/hooks/data/attendances/use-teacher-student-attendance.ts
"use client";

import { useQuery } from "@tanstack/react-query";

import { getTeacherStudentAttendanceAction } from "@/services/attendance/actions";
import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";

export function useTeacherStudentAttendance(
  studentId: string,
  classId: string,
  options?: { enabled?: boolean },
) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: CACHE_KEYS.ATTENDANCES.TEACHER_STUDENT(classId, studentId),
    queryFn: async () => {
      const res = await getTeacherStudentAttendanceAction({ studentId, classId });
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
