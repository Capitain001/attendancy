// src/hooks/data/notes/use-student-notes.ts
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { CACHE_KEYS, CACHE_TIME } from "@/config/client_cache";
import { createNoteAction, getResourceNotesAction, removeNoteAction, updateNoteAction } from "@/services/note/actions";

/** Notes privées de l'enseignant sur un étudiant, et leurs mutations. */
export function useStudentNotes(studentId: string) {
  const queryClient = useQueryClient();
  const queryKey = CACHE_KEYS.NOTES.BY_STUDENT(studentId);

  const { data, isPending, error, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await getResourceNotesAction({ resourceType: "STUDENT", targetId: studentId });
      if ("error" in res) throw new Error(res.error);
      return res.data;
    },
    staleTime: CACHE_TIME.SHORT,
  });

  // Retourne la promesse : la mutation se termine une fois la liste à jour
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const save = useMutation({
    mutationFn: async ({ noteId, content }: { noteId: string | null; content: string }) => {
      const res = noteId
        ? await updateNoteAction({ noteId, data: { content } })
        : await createNoteAction({ resourceType: "STUDENT", targetId: studentId, content });
      if ("error" in res) throw new Error(res.error);
    },
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: async (noteId: string) => {
      const res = await removeNoteAction({ noteId });
      if ("error" in res) throw new Error(res.error);
    },
    onSuccess: refresh,
  });

  return {
    notes: data ?? [],
    isPending,
    // Un rafraîchissement raté ne doit pas masquer des données déjà chargées
    error: data === undefined && error instanceof Error ? error.message : null,
    refetch,
    save,
    remove,
  };
}
