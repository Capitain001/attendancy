import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuthUser } from "@attendancy/auth";
import { getTeacherPastSessionsAction } from "@/services/session/actions";
import { TeacherPastSessionList } from "@/components/session/TeacherPastSessionList";

export const Route = createFileRoute("/_app/sessions/")({
  // Pagination par `?page=` (même contrat que la page web), repliée sur 1 si absente ou invalide.
  validateSearch: (search: Record<string, unknown>) => ({
    page: Math.max(1, Math.trunc(Number(search.page)) || 1),
  }),
  component: TeacherPastSessionsPage,
});

function TeacherPastSessionsPage() {
  const user = useAuthUser();
  const teacherId = user?.organization?.teacherId;
  const { page } = Route.useSearch();

  const { data, isPending, error } = useQuery({
    queryKey: ["teacher", "past-sessions", teacherId, page],
    enabled: Boolean(teacherId),
    queryFn: async () => {
      // `enabled` garantit teacherId ; le serveur re-vérifie de toute façon qu'il s'agit du sien.
      const res = await getTeacherPastSessionsAction({ teacherId: teacherId!, page });
      if ("error" in res || !res.data) {
        throw new Error(("error" in res && res.error) || "Impossible de charger vos séances.");
      }
      return res.data;
    },
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <h1 className="text-xl font-semibold text-foreground">Séances passées</h1>

        {!teacherId ? (
          <p role="alert" className="text-sm text-destructive">
            Profil enseignant introuvable.
          </p>
        ) : isPending ? (
          <p className="text-sm text-muted-foreground">Chargement des séances…</p>
        ) : error || !data ? (
          <p role="alert" className="text-sm text-destructive">
            {error instanceof Error ? error.message : "Impossible de charger vos séances."}
          </p>
        ) : (
          <>
            <TeacherPastSessionList sessions={data.sessions} basePath="/sessions" closingBasePath="/closing" />

            <nav className="flex justify-between text-sm" aria-label="Pagination">
              {page > 1 ? (
                <Link to="/sessions" search={{ page: page - 1 }} className="hover:underline">
                  ← Plus récentes
                </Link>
              ) : (
                <span />
              )}
              {data.hasNext && (
                <Link to="/sessions" search={{ page: page + 1 }} className="hover:underline">
                  Plus anciennes →
                </Link>
              )}
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
