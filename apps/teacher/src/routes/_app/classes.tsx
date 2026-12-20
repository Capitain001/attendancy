import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getPersonalClassesAction } from "@/services/class/actions";
import { PersonalClassesScreen } from "@/components/personal/teacher/class/PersonalClassesScreen";

export const Route = createFileRoute("/_app/classes")({
  component: TeacherClassesPage,
});

// Même clé que la route planning : une seule requête partagée dans le cache React Query.
// Lecture seule : création / renommage / archivage ne sont pas dans l'allowlist RPC.
function TeacherClassesPage() {
  const { data: classes, isPending, error } = useQuery({
    queryKey: ["personal", "classes"],
    queryFn: async () => {
      const res = await getPersonalClassesAction();
      if ("error" in res || !res.data) {
        throw new Error(("error" in res && res.error) || "Impossible de charger vos classes.");
      }
      return res.data;
    },
  });

  return (
    <div className="px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <h1 className="text-xl font-semibold text-foreground">Mes classes</h1>

        {isPending ? (
          <p className="text-sm text-muted-foreground">Chargement des classes…</p>
        ) : error || !classes ? (
          <p role="alert" className="text-sm text-destructive">
            {error instanceof Error ? error.message : "Impossible de charger vos classes."}
          </p>
        ) : (
          <PersonalClassesScreen classes={classes} />
        )}
      </div>
    </div>
  );
}
