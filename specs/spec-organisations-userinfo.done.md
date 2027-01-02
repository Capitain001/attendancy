# Passation : supprimer `organizations[]` de `UserInfo` et d'`app_metadata`

Rédigée le 1er janvier 2027. Dépôt `github.com/Capitain001/attendancy`, branche `main`, commit de référence `ccab6a5`.

## Prompt de reprise

```text
Reprends la tâche « supprimer organizations[] d'app_metadata et de UserInfo » sur
github.com/Capitain001/attendancy (main). Lis d'abord en entier la passation jointe
(passation-organisations-userinfo.md), puis CLAUDE.md, apps/web/src/services/SERVICE_CONTEXT.md,
docs/skills/service-module-pattern/SKILL.md, les règles de docs/skills/good-practices/
et le CLAUDE.md de chaque service ou module touché.

Vérifie que main n'a pas bougé depuis ccab6a5, puis écris le patch : la conception est
validée, ne la redemande pas. La base était à 0 erreur TypeScript et 562 tests passés,
inutile de la remesurer. À la fin : tsc sans erreur, tests au vert, diff relu (fins de
ligne préservées). Signale les points ouverts sans les trancher seul. Propose au maximum
3 règles candidates pour le registre des bonnes pratiques. Réponds en français.
```

## Objectif, dans les mots de l'utilisateur

1. D'abord supprimer le tableau des organisations, qui est le vrai goulot (il est embarqué dans le JWT, donc dans les cookies de chaque requête).
2. La base de données devient la source pour lister les organisations et en changer.
3. Ne pas requêter à chaque fois des données qui n'ont pas changé (`teacherId`, `studentId`, etc.) : `app_metadata.organization` reste le snapshot de l'organisation active, réécrit quand il change.

## État au moment de la passation

- **Aucun code de cette tâche n'est sur le dépôt distant.** Une session précédente avait écrit un patch dans son bac à sable (environ 30 fichiers), jamais poussé. Considère-le perdu et repars de `main`.
- Base avant modification : 0 erreur TypeScript, 562 tests unitaires passés.
- `departmentId` est **déjà retiré** de `UserOrganization`, de `Teacher` et de `UserInfo.Organization` (commit `ccab6a5`, avec migration). Rien à faire sur ce sujet. `apps/web/src/types/database.ts` le mentionne encore : types Supabase générés, hors périmètre.
- Les données d'accès viennent d'`app_metadata` (écriture serveur seulement), pas de `user_metadata`. Elles sont fiables pour autoriser.
- Les services métier lus jusqu'ici consomment `user.organization` (l'active), pas le tableau. Ils ne changent pas.

## Conception validée

- Garder `organization` dans `app_metadata`, supprimer `organizations`.
- Pas de trigger SQL ni de nouveau mécanisme de synchronisation : le service qui modifie une donnée de l'organisation active réécrit `organization` et invalide le cache.
- Pas de repli sur l'ancien contrat.
- Deux lectures à ajouter dans `apps/web/src/services/user-organization/database/user-organization.queries.ts`, exposées aux modules via `server.ts` et au front via `actions/`.

Les versions ci-dessous corrigent celles de la discussion : plus de `departmentId`, et la liste part de `userOrganization` et non de `user` (règle du projet : un service requête sur son propre modèle). Elles n'ont été ni compilées ni testées.

```ts
// Une organisation : changement d'organisation ou de profil.
export async function findOrganizationSnapshot(userId: string, orgId: string) {
  const profile = { where: { orgId, deletedAt: null }, select: { id: true } };

  const membership = await prisma.userOrganization.findUnique({
    where: { userId_orgId: { userId, orgId }, status: "ACTIVE" },
    select: {
      isResponsable: true,
      organization: { select: { id: true, name: true, slug: true, logo: true, type: true } },
      user: { select: { teacher: profile, student: profile, parent: profile, direction: profile } },
    },
  });

  return membership ? buildOrganizationSnapshot(membership) : null;
}

// Toutes les organisations : affichage seulement, jamais écrit dans les métadonnées.
export function getUserOrganizationSummaries(userId: string) {
  const profile = { where: { deletedAt: null }, select: { id: true, orgId: true } };

  return prisma.userOrganization.findMany({
    where: { userId },
    select: {
      role: true,
      status: true,
      isResponsable: true,
      organization: { select: { id: true, name: true, slug: true, logo: true, type: true } },
      user: { select: { teacher: profile, student: profile, parent: profile, direction: profile } },
    },
  });
}
```

`buildOrganizationSnapshot` est à écrire : fonction pure et testée (par exemple dans `helpers/`), qui produit un `Organization` et rattache chaque profil par `orgId`. Un `slug` ou un `logo` à `null` devient `undefined`.

## Changements à faire

Chemins relatifs à `apps/web/src/`, sauf mention contraire.

### Contrat et types

| Fichier | Changement |
|---|---|
| `packages/user/src/types.ts` | retirer `organizations` d'`AppMetadata` et d'`APP_METADATA_KEYS` (vérifier les schémas liés) |
| `packages/user/src/map-user-info.ts` | retirer le mapping du tableau |
| `types/user.ts` | retirer la clé de `SENSITIVE_USER_KEYS` et de l'exemple JSON |
| `types/invitation.ts`, `modules/invitation/metadata.ts` | retirer `organizations` des métadonnées d'invitation |

### Écritures

| Fichier | Changement |
|---|---|
| `modules/user/access.ts` | `syncUserOrganizationProfile` : écrire `findOrganizationSnapshot(userId, orgId)`. `setCurrentOrganization` : aucun appelant trouvé, supprimer |
| `modules/user/profile.ts` | supprimer `updateOrganizationsProfile` et `findUserOrganization` (plus d'appelant ensuite) ; garder les autres helpers |
| `modules/auth/members/complete-signup.ts` | n'écrire que `organization` |
| `modules/auth/members/inbox-invitation.ts` | écrire `organization` s'il n'y a pas d'organisation active, **ou si l'invitation concerne l'active** |
| `services/organization/actions/organization.mutations.ts` | création, identité, `setCurrentOrganizationAction`, `selectOrganizationProfileAction` : plus de fusion, lire `findOrganizationSnapshot` |
| `features/personal/services/organization/actions/organization.mutations.ts` | vérifier l'espace personnel en base au lieu de le chercher dans le tableau |
| `services/admission/access.ts` | `grantStudentOrgAccess` : plus de tableau. Si l'organisation rejointe est l'active, fusionner avec `access.organization` pour ne pas perdre les autres ids de profil |

Dans `syncUserOrganizationProfile`, vérifier que l'adhésion est bien `ACTIVE` en base avant la lecture, sinon elle renvoie `null`. Ne jamais écrire `organization: undefined` par accident.

### Lectures et affichage

| Fichier | Changement |
|---|---|
| `app/auth/org/info/page.tsx` | liste issue des summaries, via une action |
| `app/auth/org/profile/page.tsx` | idem ; conserver le cas virtuel `personal` |
| `components/users/profile/ProfileSection.tsx`, `UserProfileCard.tsx` | recevoir la liste en prop |
| `services/user-organization/actions/user-organization.queries.ts` | nouvelle action `get…` basée sur `getUserInfo`, pas sur `authAccess` seul : l'utilisateur peut ne pas avoir d'organisation active |

### Cache, tests, documentation

- `modules/user/lru-cache.ts`, `cache/operations.ts`, `usage/cache_invalidation.ts` : `removeUsersByOrgAccess` ne verrait plus que l'organisation active. Son seul appelant est `CacheInvalidation.onOrganizationDeleted` (présent dans `cache/operations.ts` et `usage/cache_invalidation.ts`), pour lequel aucun appel n'a été trouvé : retirer les deux après vérification.
- `scripts/test-inbox-backend.ts` (sous `apps/web/`) et `packages/user/tests/user.unit.test.ts` : retirer le tableau.
- `CLAUDE.md` de `modules/user`, `services/admission` et `services/user-organization` : mettre à jour.

`apps/teacher` et `apps/desktop` : aucun usage trouvé par recherche.

## Données existantes

Retirer la clé du code ne la supprime pas des comptes : les JWT restent lourds tant que `app_metadata.organizations` existe.

1. Avant : vérifier une fois que chaque entrée du tableau a sa ligne `UserOrganization`.
2. Après déploiement : purger la clé (`organizations: null`) avec un script ponctuel. La clé ne sera plus typée, prévoir l'appel en conséquence.

Écrire le script, mais ne pas l'exécuter sur des données réelles sans accord.

## Pièges

- `services/organization/actions/organization.mutations.ts` mélange des fins de ligne CRLF et LF. Les préserver : la session précédente avait probablement converti le fichier (environ 400 lignes de diff).
- La session précédente s'était arrêtée sur une erreur tsc : `getCurrentUserOrganizationsAction` utilisée dans `org/profile/page.tsx` sans import.
- Règles du projet : Prisma seulement dans `services/*/database/` ; le front passe par `actions/` ; `"use server"` seulement dans `actions/` ; lectures préfixées `get*`.
- `docs/skills/` est à la racine du dépôt, pas sous `apps/web/`.
- Bac à sable : `binaries.prisma.sh` et les polices Google sont bloqués. Depuis `apps/web/` :
  ```bash
  PRISMA_SCHEMA_ENGINE_BINARY=/bin/true \
  DATABASE_URL=postgresql://x:x@localhost:5432/x \
  DIRECT_URL=postgresql://x:x@localhost:5432/x \
  bunx prisma generate && bunx next typegen
  ```
  `prisma.config.ts` exige `DIRECT_URL` ; le `postinstall` de `bun install` échoue sans elle.

## Points ouverts (à signaler, pas à trancher seul)

| Point | Détail |
|---|---|
| Désactivation d'un membre (bug probable) | `setMemberStatusWithAudit` (`services/organization/database/organization.mutations.ts`) écrit `status` au niveau global d'`app_metadata` : le compte serait désactivé dans toutes ses organisations |
| Identité d'organisation | `updateOrgIdentityAction` ne met à jour que l'auteur ; les autres membres gardent l'ancien nom ou slug |
| Cache LRU | en mémoire : avec plusieurs instances, une valeur périmée peut survivre jusqu'à 10 minutes |
| Statuts autorisés | la lecture n'accepte que `ACTIVE` ; à élargir si un membre `ON_LEAVE` doit garder l'accès |
