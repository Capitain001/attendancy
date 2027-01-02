# Next.js 16.5 — Erreur `blocking-prerender-dynamic` et `await connection()`

Date : 2 janvier 2027 — Contexte : passage à `next@^16.5.3` avec `cacheComponents: true` (`apps/web/next.config.ts`).

---

## 1. Le problème

Depuis Next.js 16.3+ (et renforcé en 16.5), lorsque `cacheComponents: true` est activé, Next.js valide que **chaque route** peut produire un shell statique permettant une navigation instantanée (*Instant Navigations*).

Dès qu'un segment (`page.tsx` ou `layout.tsx`) effectue un accès dynamique non caché **en dehors d'une frontière `<Suspense>` propre à ce segment** :
- `await connection()`
- `cookies()`, `headers()`, `params`, `searchParams`
- `fetch(...)` ou requête DB sans `"use cache"`

Next.js lève l'erreur :

```text
Error: Route "<route>": Next.js encountered uncached data during prerendering or a navigation.
`fetch(...)` or `connection()` accessed outside of `<Suspense>` prevents the route from being
prerendered or the navigation from being instant, leading to a slower user experience.
Learn more: https://nextjs.org/docs/messages/blocking-prerender-dynamic
```

### Pourquoi le `<Suspense>` de `RootLayout` ne suffit pas
Dans `apps/web/src/app/layout.tsx`, `<Suspense fallback={null}>{children}</Suspense>` est placé **au-dessus** de la frontière de navigation des routes enfants. Lors d'une navigation client vers une route enfant, `RootLayout` reste monté et ne re-suspend pas : Next.js exige donc que la frontière `<Suspense>` (ou un `loading.tsx`) se trouve **à l'intérieur** de la route concernée, ou que le segment opte explicitement hors de cette validation.

*(Effet secondaire observé sur `/` : comme `getUserInfo()` utilise `React.cache()`, la promesse partagée avec `<AsyncHeader />` faisait pointer la stack trace vers `layout.tsx:28` alors que la violation venait de `src/app/page.tsx`.)*

---

## 2. Ce qui est déjà corrigé

1. **Routes publiques d'entrée** (patch `navigation-instantanee-accueil-connexion.patch`) :
   - `apps/web/src/app/page.tsx` : `HomePage` synchrone + `<Suspense>` autour de `HomeAccountLink`.
   - `apps/web/src/app/login/page.tsx` : `LoginPage` synchrone + `<Suspense>` autour de `LoginFormSection`.

2. **8 pages purement clientes / statiques** (suppression du `await connection()` inutile) :
   - `apps/web/src/app/(app)/personal/[slug]/teacher/page.tsx`
   - `apps/web/src/app/(app)/personal/[slug]/teacher/notifications/page.tsx`
   - `apps/web/src/app/(app)/personal/[slug]/teacher/notifications/settings/page.tsx`
   - `apps/web/src/app/(app)/[slug]/teacher/notifications/page.tsx`
   - `apps/web/src/app/(app)/[slug]/teacher/notifications/settings/page.tsx`
   - `apps/web/src/app/(app)/[slug]/direction/evaluation/page.tsx`
   - `apps/web/src/app/(app)/[slug]/direction/schedule/events/page.tsx`
   - `apps/web/src/app/admin/seed/page.tsx`

---

## 3. Ce qui reste à traiter (61 fichiers actifs)

Il reste **61 fichiers actifs** (hors `.md` et `page copy.tsx`) appelant `await connection()` en tête de composant :

### Point critique prioritaire : un layout
- `apps/web/src/app/(app)/personal/[slug]/teacher/layout.tsx`
  - Appelle `await connection()` + `await params` au niveau du layout. Comme c'est un layout parent, il impacte **toutes** les routes `/personal/[slug]/teacher/*`.
  - Solution recommandée : isoler la barre de navigation qui lit `params` dans un sous-composant `<Suspense>` interne au layout (sans `await connection()`, car `await params` suffit déjà à marquer le sous-composant dynamique).

### Pages restantes par espace
- **Espace personnel prof** (`apps/web/src/app/(app)/personal/[slug]/teacher/`) : **14 pages**
  - `attendance/page.tsx`, `courses/page.tsx`, `evaluations/page.tsx`, `planning/page.tsx`, `session/page.tsx`, `sessions/page.tsx`, `sessions/[sessionId]/page.tsx`, `students/page.tsx`, `closing/[scheduleId]/page.tsx`
  - `classes/[classId]/page.tsx`, `classes/[classId]/courses/page.tsx`, `classes/[classId]/courses/[courseId]/page.tsx`, `classes/[classId]/courses/[courseId]/evaluations/page.tsx`, `classes/[classId]/courses/[courseId]/evaluations/[evaluationId]/page.tsx`, `classes/[classId]/students/page.tsx`
- **Espace institution — Direction** (`apps/web/src/app/(app)/[slug]/direction/`) : **31 pages**
- **Espace institution — Enseignant** (`apps/web/src/app/(app)/[slug]/teacher/`) : **8 pages**
- **Espace institution — Étudiant** (`apps/web/src/app/(app)/[slug]/student/`) : **4 pages** (dont `attendance/page.tsx` qui appelle `new Date()` dans un mock)
- **Autres** : `apps/web/src/app/admin/page.tsx`, `apps/web/src/app/auth/check-email/page.tsx`

---

## 4. Stratégies possibles pour la suite

### Option A — Migration progressive avec `<Suspense>` / `loading.tsx` *(recommandée pour l'espace perso prof)*
Pour chaque page qui lit `params` ou appelle des Server Actions :
1. Garder `export default function Page(props)` **synchrone**.
2. Déplacer le chargement serveur (`await params`, `get*Action`) dans un sous-composant `async` interne enveloppé dans `<Suspense fallback={...}>` (ou ajouter un `loading.tsx` au segment).
3. Retirer `await connection()` dès lors que le sous-composant lit déjà des données dynamiques (`cookies()` via `authAccess`/`getUserInfo`, `params`, `searchParams`).

### Option B — Déblocage rapide sur les sections non prioritaires (`export const instant = false`)
Sur les segments qui ne sont pas encore prioritaires (ex. pages Direction institutionnelles), exporter :

```ts
export const instant = false
```

Cela dit explicitement à Next.js 16.5 d'autoriser le rendu bloquant traditionnel sur ces routes sans erreur de build/dev, en attendant de les passer en streaming `<Suspense>`.

### Option C — Combinée *(meilleur compromis)*
1. Corriger immédiatement `personal/[slug]/teacher/layout.tsx` + les 14 pages de l'espace perso prof avec `<Suspense>` (Option A) pour garder des transitions fluides sur le MVP prof.
2. Poser `export const instant = false` sur les autres pages dynamiques (`[slug]/direction`, `[slug]/teacher`, `[slug]/student`, `admin`) pour un `next build` / `next dev` 100 % propre immédiatement, puis migrer progressivement.
