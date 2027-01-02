---
name: nextjs-ppr
description: >
  Rendu et navigation instantanée avec Next.js 16.5 (cacheComponents: true).
  À utiliser AVANT de créer ou modifier une page.tsx, un layout.tsx ou un
  loading.tsx sous apps/web/src/app, dès qu'un composant serveur lit cookies,
  headers, params, searchParams ou des données non cachées, avant d'écrire
  `await connection()` ou `export const instant`, et dès qu'apparaît une erreur
  "blocking-prerender-*", "blocking-route" ou "outside of <Suspense>".
---

# Next.js 16.5 : rendu partiel et navigation instantanée

## La règle

**Toute donnée propre à la requête se lit sous une frontière `<Suspense>` située
à l'intérieur de la route visitée** (`loading.tsx` du segment, ou `<Suspense>`
dans la page ou le layout).

Sont concernés : `cookies()`, `headers()`, `params`, `searchParams`,
`connection()`, `getUserInfo()`, les actions `get*`, Prisma et `fetch` sans
`"use cache"`.

`await connection()` **ne corrige pas** cette erreur : c'est lui-même un accès
à placer sous `<Suspense>`.

## Pourquoi le `<Suspense>` du root layout ne suffit pas

Il couvre le premier chargement. Lors d'une navigation client, les layouts
partagés restent montés : une frontière placée au-dessus ne fournit pas
d'écran d'attente à la route de destination. Le `loading.tsx` d'un segment
parent ne suffit pas toujours non plus : dans l'espace prof personnel, chaque
page a dû recevoir le sien.

## Quoi faire, dans l'ordre

1. **La page ne lit rien côté serveur** (écran client) : fonction synchrone,
   ni `connection()` ni `loading.tsx`.
2. **Une partie de la page est statique** : page synchrone, la lecture descend
   dans un sous-composant `async` enveloppé dans `<Suspense>`.
3. **Toute la page dépend des données** : ajouter un `loading.tsx` dans le même
   dossier que `page.tsx`.
4. **Le segment doit bloquer volontairement** (ex. contrôle d'accès avant tout
   affichage) : `export const instant = false`, avec un commentaire qui dit
   pourquoi.

### Cas 2 : frontière dans la page

```tsx
export default function Page({ params }: { params: Promise<{ classId: string }> }) {
  return (
    <main>
      <h1>Élèves</h1>
      <Suspense fallback={<Loader />}>
        <Students params={params} />
      </Suspense>
    </main>
  );
}

async function Students({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  // lecture via actions/
}
```

Passer la promesse `params` telle quelle : l'attendre dans `Page` remettrait
l'accès hors de la frontière.

### Cas 3 : `loading.tsx`

```tsx
export { Loader as default } from "@/components/loaders/AppLoaders";
```

## Layouts

Un layout qui attend une donnée bloque tout ce qu'il contient, et le
`loading.tsx` du même segment ne le couvre pas. Garder le layout synchrone et
isoler la partie dynamique :

```tsx
export default function Layout({ children, params }: LayoutProps) {
  return (
    <>
      <Suspense fallback={null}>
        <Nav params={params} />
      </Suspense>
      {children}
    </>
  );
}
```

Exemple réel : `app/(app)/personal/[slug]/teacher/layout.tsx`.

## `await connection()`

Réservé au rendu qui doit attendre la requête **sans** lire cookies, headers,
params ni searchParams : `new Date()`, `Math.random()`, pilote de base
synchrone. Il se place sous `<Suspense>`, juste avant la valeur concernée.
Ne pas l'ajouter « par précaution ».

## `export const instant = false`

- Désactive la validation du segment, il ne rend pas la navigation rapide.
- Sur un layout, il **ne dispense pas** les pages enfants : les navigations
  entre elles restent validées.
- Interdit dans un fichier `"use client"`.
- Ne pas le poser en masse pour faire taire les erreurs.

Exemple réel : `app/(app)/[slug]/layout.tsx`.

## Anti-patterns

```tsx
// ❌ connection() en tête de page, sans frontière propre à la route
export default async function Page() {
  await connection();
  const data = await getDataAction();
}

// ❌ "getUserInfo() rend la page dynamique, rien à faire" : il faut une frontière

// ❌ params attendu en tête d'un layout
```

## Vérifier

La validation ne tourne qu'en développement, sur les routes réellement
visitées : des logs propres ne prouvent rien pour les autres. Pour chaque route
créée ou modifiée :

1. `next dev`, charger l'URL directement.
2. Y arriver aussi par un lien, depuis une page voisine.
3. Aucune erreur dans l'overlay ni dans les logs.

## Checklist avant commit

- [ ] Aucun accès dynamique hors `<Suspense>` ou sans `loading.tsx` du segment
- [ ] Layouts synchrones, ou `instant = false` justifié
- [ ] Aucun `connection()` ajouté à côté d'une lecture de cookies ou de params
- [ ] Route testée en chargement direct et en navigation

## Références

- `docs/analyses/nextjs-16-5-instant-navigation-connection.md`
- `node_modules/next/dist/docs/messages/blocking-prerender-dynamic.md`
- `node_modules/next/dist/docs/app/api-reference/file-conventions/route-segment-config/instant.md`
