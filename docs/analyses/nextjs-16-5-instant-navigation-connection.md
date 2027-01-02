# Next.js 16.5 — Erreur `blocking-prerender-dynamic` / `blocking-prerender-runtime` et `await connection()`

Date : 2 janvier 2027 — Contexte : passage à `next@^16.5.3` avec `cacheComponents: true` (`apps/web/next.config.ts`).

---

## 1. Le problème

Depuis Next.js 16.3+ (et renforcé en 16.5), lorsque `cacheComponents: true` est activé, Next.js valide que **chaque segment feuille** peut produire un shell statique permettant une navigation instantanée (*Instant Navigations*).

Dès qu'un `page.tsx` ou `layout.tsx` effectue un accès dynamique non caché **en dehors d'une frontière `<Suspense>` propre à ce segment** :
- `await connection()` ou `fetch(...)` / requête DB non cachée → `blocking-prerender-dynamic`
- `cookies()`, `headers()`, `params`, `searchParams` → `blocking-prerender-runtime`

### Règle clé vérifiée en dev
Un `<Suspense>` dans `RootLayout` ou un `loading.tsx` dans un segment **parent** (ex. `personal/[slug]/teacher/loading.tsx`) est **au-dessus** de la frontière de navigation des sous-routes. Il ne protège **pas** les pages enfants : chaque route feuille doit avoir son propre `loading.tsx` (dans le même dossier que `page.tsx`), ou un `<Suspense>` interne dans `page.tsx`, ou `export const instant = false`.

*(Effet secondaire observé sur `/` : `getUserInfo()` partageant un `React.cache()` avec `<AsyncHeader />`, la stack trace pointait vers `layout.tsx:28` alors que la violation venait de `src/app/page.tsx`.)*

---

## 2. Ce qui est réglé et vérifié en `next dev`

1. **Entrée publique** (`navigation-instantanee-accueil-connexion.patch`) :
   - `apps/web/src/app/page.tsx` et `apps/web/src/app/login/page.tsx` : composants racine synchrones + `<Suspense>` interne autour des lectures dynamiques (`getUserInfo()`, `searchParams`).

2. **8 pages purement clientes / statiques** (suppression du `await connection()` inutile) :
   - `personal/[slug]/teacher/page.tsx`, `notifications/page.tsx`, `notifications/settings/page.tsx`
   - `[slug]/teacher/notifications/page.tsx`, `notifications/settings/page.tsx`
   - `[slug]/direction/evaluation/page.tsx`, `[slug]/direction/schedule/events/page.tsx`
   - `admin/seed/page.tsx`

3. **Layouts** (`navigation-instantanee-layouts.patch`) :
   - `[slug]/layout.tsx` : `export const instant = false` (garde d'accès volontairement bloquante à l'entrée dans l'espace).
   - `personal/[slug]/teacher/layout.tsx` : `await connection()` retiré, navigation sous `<Suspense>`.
   - `[slug]/direction/layout.tsx`, `[slug]/student/layout.tsx`, `[slug]/teacher/layout.tsx` : sidebar et fil d'Ariane sous `<Suspense>` via `RoleSidebarSlots.tsx`, `{children}` libre.
   - `[slug]/settings/layout.tsx` : `SettingsNav` sous `<Suspense>`.

4. **Espace prof personnel complet** (`navigation-instantanee-prof-perso.patch`) :
   - **20 `loading.tsx`** ajoutés sur chaque segment feuille de `apps/web/src/app/(app)/personal/[slug]/teacher/` (`attendance`, `classes`, `classes/[classId]`, `courses`, `evaluations`, `[evaluationId]`, `invitation`, `students`, `closing/[scheduleId]`, `planning`, `session`, `sessions`, `sessions/[sessionId]`, `start`).
   - **Vérifié en `next dev` réel** : zéro erreur `blocking-prerender-*` sur l'ensemble du parcours prof personnel (`invitation`, `evaluations`, `courses/[courseId]/evaluations/[evaluationId]`, `sessions`, `students`).

---

## 3. Ce qui reste à traiter plus tard (hors espace prof personnel)

**45 pages + 1 layout imbriqué** dans les espaces institutionnels / annexes (non encore couverts par un `loading.tsx` feuille ou `<Suspense>` interne) :

- **Institution — Direction** (`apps/web/src/app/(app)/[slug]/direction/`) : **31 pages** appelant `await connection()` + le layout `direction/academic/promotions/[classId]/layout.tsx` (qui charge la classe avant rendu).
- **Institution — Enseignant** (`apps/web/src/app/(app)/[slug]/teacher/`) : **8 pages** (`closing/[scheduleId]`, `courses`, `courses/[id]`, `courses/[id]/evaluations`, `planning`, `sessions`, `sessions/[sessionId]`, `students`).
- **Institution — Étudiant** (`apps/web/src/app/(app)/[slug]/student/`) : **4 pages** (`page.tsx`, `attendance`, `planning`, `session`).
- **Paramètres** (`apps/web/src/app/(app)/[slug]/settings/`) : pas encore de `loading.tsx` sur les onglets enfants.
- **Autres** : `apps/web/src/app/admin/page.tsx`, `apps/web/src/app/auth/check-email/page.tsx`.

---

## 4. Recette pour traiter le reste quand nécessaire

- **Même approche que `navigation-instantanee-prof-perso.patch` (recommandée)** : ajouter un `loading.tsx` (`Loader`) dans chaque dossier feuille concerné (ou isoler le fetch dans un sous-composant `<Suspense>` interne au `page.tsx`), et passer les layouts imbriqués (`promotions/[classId]/layout.tsx`) sous `<Suspense>` ou `export const instant = false`.
- **Déblocage express** : `export const instant = false` sur une route bloquante qui ne justifie pas de streaming.
