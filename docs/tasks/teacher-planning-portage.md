# Plan de portage : Planning personnel enseignant vers `apps/teacher`

Portage de `apps/web/src/app/(app)/personal/[slug]/teacher/planning/page.tsx` vers `apps/teacher/src/routes/_app/planning.tsx` sans déplacer les composants UI dans `packages/ui` (`apps/teacher` aliasant déjà `@/*` vers `../web/src/*`).

---

## 1. Exposer les 3 Server Actions manquantes dans le RPC (`apps/web/src/lib/rpc/actions.ts`)

`TeacherPersonalPlanning` utilise `usePlanningEvents` et `useTeacherPlanningAvailability` (`useAvailability`), qui importent trois actions `'use server'` actuellement absentes de `packages/rpc/src/generated/` :
- `restoreScheduleAction` (importée depuis `@/services/schedule/actions`)
- `checkConflictsAction` et `checkAvailabilityAction` (importées depuis `@/services/planning/conflict/actions`, qui importe `prisma` et `@/generated/prisma/client`).

**Modification dans `apps/web/src/lib/rpc/actions.ts` :**
```ts
import {
  getSchedulesAction,
  createScheduleAction,
  updateScheduleAction,
  deleteScheduleAction,
  restoreScheduleAction,
  getTeacherDailyScheduleAction,
  getTeacherNextScheduleAction,
} from "@/services/schedule";
import {
  checkConflictsAction,
  checkAvailabilityAction,
} from "@/services/planning/conflict/actions";

export const ACTIONS = {
  // ...existant
  restoreScheduleAction,
  checkConflictsAction,
  checkAvailabilityAction,
} as const;
```

Puis régénération des stubs dans `packages/rpc/src/generated/` (via le script de génération RPC du repo).

---

## 2. Intercepter `@/services/planning/conflict/actions` dans `apps/teacher`

Dans `apps/teacher/vite.config.ts` et `apps/teacher/tsconfig.json`, la règle générique `^@/services/([^/]+)(/actions)?$` ne matche qu'un seul segment après `@/services/`. Sans règle dédiée, `@/services/planning/conflict/actions` tombe sur `@/*` (`apps/web/src/...`) et embarque `prisma` côté client.

**Ajout dans `apps/teacher/vite.config.ts` (avant la règle générique `@/services/`) :**
```ts
{
  find: "@/services/planning/conflict/actions",
  replacement: path.resolve(__dirname, "../../packages/rpc/src/generated/planning-conflict.ts"),
},
```

**Ajout dans `apps/teacher/tsconfig.json` :**
```json
"@/services/planning/conflict/actions": ["../../packages/rpc/src/generated/planning-conflict.ts"],
```

*(Le nom exact du fichier généré dans `packages/rpc/src/generated/` sera aligné sur la sortie du générateur RPC.)*

---

## 3. Créer la route client `apps/teacher/src/routes/_app/planning.tsx`

Remplace le Server Component Next.js :
- `teacherId` provient de `user?.organization?.teacherId` via `useAuthUser()` (`packages/auth/src/useAuthUser.ts` et `packages/user/src/types.ts:L54`), et **non** de `user?.id` (qui est l'identifiant utilisateur Auth).
- Les classes sont chargées côté client via `getPersonalClassesAction` (`packages/rpc/src/generated/personal-class.ts`).
- `NuqsAdapter` est déjà monté dans `packages/app/src/RootLayout.tsx`, donc `usePlanningMonth()` dans `TeacherPersonalPlanning` fonctionne tel quel.
- `TeacherPersonalPlanning` gère déjà ses requêtes `planningResourcesQuery` et `planningSchedulesQuery` via `useQuery`.

**Contenu de `apps/teacher/src/routes/_app/planning.tsx` :**
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuthUser } from "@attendancy/auth";
import { getPersonalClassesAction } from "@/services/personal-class/actions";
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
```

---

## 4. Ajouter l'entrée dans la navigation (`apps/teacher/src/routes/_app/route.tsx`)

```tsx
type NavItem = {
  heading: string;
  to: "/home" | "/planning" | "/sessions";
};

const navItems: NavItem[] = [
  { heading: "Accueil", to: "/home" },
  { heading: "Planning", to: "/planning" },
  { heading: "Séances", to: "/sessions" },
];
```

---

## 5. Vérifications après implémentation

- `bun --cwd apps/teacher check-types` (`tsc --noEmit`)
- `bun --cwd apps/teacher build` (vérifier qu'aucun module serveur `prisma` / `next/server` n'est embarqué dans le bundle Vite)
