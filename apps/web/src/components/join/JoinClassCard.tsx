"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getJoinableClassAction, joinClassAction } from "@/services/admission";
import { supabase } from "@/utils/supabase/client";
import { hasStudentSpaceAccess, resolveClassJoinOutcomeMessage } from "./class-join-outcome";

export function JoinClassCard({ code }: { code: string }) {
  const preview = useQuery({
    queryKey: ["class-join", "preview", code],
    queryFn: async () => {
      const r = await getJoinableClassAction({ code });
      if (!r.data) throw new Error(r.error);
      return r.data;
    },
    retry: false,
  });

  const join = useMutation({
    mutationFn: async () => {
      const r = await joinClassAction({ code });
      if (!r.data) throw new Error(r.error);
      // La session du navigateur reprend les nouveaux accès.
      if (hasStudentSpaceAccess(r.data.outcome)) await supabase.auth.refreshSession();
      return r.data;
    },
  });

  if (preview.isLoading) return <p>Chargement…</p>;
  if (!preview.data) return <p role="alert">{preview.error?.message}</p>;

  const { className, orgName, requiresApproval, isJoinable } = preview.data;
  const result = join.data;

  return (
    <>
      <h1 className="text-2xl font-semibold">{className}</h1>
      <p className="text-muted-foreground">{orgName}</p>

      {result ? (
        <>
          <p role="status">{result.warning ?? resolveClassJoinOutcomeMessage(result.outcome)}</p>
          {!result.warning && hasStudentSpaceAccess(result.outcome) && (
            <Button asChild>
              <Link href="/auth/redirect" prefetch={false}>Accéder à mon espace</Link>
            </Button>
          )}
        </>
      ) : (
        <>
          {!isJoinable && <p>Les inscriptions sont fermées.</p>}
          {isJoinable && requiresApproval && <p>Le professeur validera votre demande.</p>}
          {join.error && <p role="alert" className="text-destructive">{join.error.message}</p>}
          {/* Toujours cliquable : un élève déjà inscrit peut réparer un accès non écrit. */}
          <Button type="button" disabled={join.isPending} onClick={() => join.mutate()}>
            {join.isPending ? "Envoi…" : "Rejoindre"}
          </Button>
        </>
      )}
    </>
  );
}
