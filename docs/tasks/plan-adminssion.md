## Plan `admission` — service orchestrateur (validé)

**Emplacement** : `services/admission` (s'appuie sur `services/class-access` et `services/class-request`, modèles dans `prisma/schemas/request.prisma`).

### Règles d'accès et statuts membre
- **Ordre dans `resolveClassScanOutcome`** :
  1. Refus : `CLOSED` (code fermé / classe inactive / année clôturée) → `ROLE` (non-`STUDENT`) → `SUSPENDED` → `REJECTED`.
  2. Déjà traité : `ALREADY_PENDING` → `ALREADY_ENROLLED` (`enrollment === 'ACTIVE' && orgStatus !== 'INACTIVE'`).
  3. Demande : `REQUEST` avec `needsReview = requiresApproval || enrollment === 'ENDED' || orgStatus === 'INACTIVE'` → `PENDING` si `needsReview`, sinon `ACCEPTED`.
- **Membre `SUSPENDED`** : refusé au scan **et** à l'acceptation (une suspension ne peut pas être contournée par un scan ou une demande en attente).
- **Membre `INACTIVE`** : passe en `PENDING` même en mode automatique. Réactivation uniquement quand le prof accepte, dans la même transaction, par appel explicite à `reintegrateUserOrganization`.
- **Inscription existante** : `enrollStudentInClass` laisse une inscription active inchangée et rouvre une inscription clôturée (`endedAt`) — pas de doublon à gérer.

### Flux 1 : l'élève rejoint (`joinClassAction`)
1. Vérifier la session, normaliser le code, puis `getClassAccessByCode`.
2. Dans une transaction : lire l'appartenance (rôle et statut), l'inscription et la demande, puis appeler `resolveClassScanOutcome`.
3. `PENDING` : `createClassRequest` seul.
4. `ACCEPTED` : `createClassRequest`, `ensureUserOrganization`, `createRoleSpecificEntity`, `enrollStudentInClass`.
5. Après le commit : mettre à jour l'accès de l'élève sans changer son espace actif, puis invalidations.

### Flux 2 : le prof décide (`decideClassJoinAction`)
- **Refus** : `decideClassRequest` seul.
- **Acceptation** : vérifier que l'élève n'est pas `SUSPENDED`, puis `decideClassRequest` et la même chaîne qu'en 4, avec réactivation (`reintegrateUserOrganization(tx, ...)`) si l'élève est `INACTIVE`.
- Un code fermé n'empêche pas d'accepter. Une classe inactive ou une année clôturée, si.
- **Accès après acceptation par le prof** : `setUserAccess` écrit sur l'utilisateur connecté (le prof). Utiliser `updateUserAccess(studentUserId, ...)` en fusionnant avec ses organisations actuelles.

### Changements dans l'existant
| Où | Changement |
|---|---|
| `resolveClassScanOutcome` (`class-request/policy.ts`) | Reçoit `orgStatus`. Applique l'ordre validé ci-dessus (`SUSPENDED` → refus, `INACTIVE` → `PENDING` avant `ALREADY_ENROLLED`). |
| `createClassRequest` (`class-request/database`) | Ajouter `status: { not: 'REJECTED' }` au `where` de l'`upsert` (supporté par Prisma 7 `extendedWhereUnique` : protège contre l'écrasement concurrent d'un `REJECTED`). |
| `reintegrateUserOrganization` (`user-organization/database`) | Accepter `tx` en paramètre (aujourd'hui hors transaction et invalide aussitôt). |
| `classAccessScanSelect` (`class-access/database`) | Ajouter `name`, `slug` et `type` de l'organisation, pour écrire l'accès. |

### Limite d'essais
Reportée (8 caractères sur 31 ≈ 853 milliards de codes ; aucune brique `rateLimit` existante dans `apps/web/src`).

**Hors plan** : page `/join/<code>`, UI prof, notifications.
