import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuthUser } from "@attendancy/auth";
import { getPersonalClassesAction } from "@/services/class/actions";
import { TeacherPersonalPlanning } from "@/components/teacher/planning/TeacherPersonalPlanning";

export const Route = createFileRoute("/_app/planning")({
  validateSearch: (search: Record<string, unknown>) => ({
    classId: typeof search.classId === "string" ? search.classId : undefined,
  }),
  component: TeacherPlanningPage,
});

function TeacherPlanningPage() {
  const user = useAuthUser();
  const teacherId = user?.organization?.teacherId;
  const { classId: queryClassId } = Route.useSearch();

  const { data: classes, isPending, error } = useQuery({
    queryKey: ["personal", "classes"],
    queryFn: async () => {
      const res = await getPersonalClassesAction();
      if ("error" in res || !res.data) {
        throw new Error(
          ("error" in res && res.error) || "Impossible de charger vos classes."
        );
      }
      return res.data;
    },
  });

  if (isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Chargement du planning…</div>;
  }

  if (error || !classes) {
    return (
      <div className="p-6 text-destructive">
        {error instanceof Error ? error.message : "Impossible de charger vos classes."}
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Aucune classe disponible pour afficher le planning.
      </div>
    );
  }

  const activeClass = classes.find((c) => c.id === queryClassId) ?? classes[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4">
      <TeacherPersonalPlanning
        classId={activeClass.id}
        teacherId={teacherId}
        classes={classes.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
