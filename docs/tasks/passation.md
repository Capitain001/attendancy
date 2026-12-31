## Passation : Attendancy, « rejoindre une classe » (checkpoint)

**Besoin**
Un élève, nouveau ou existant, rejoint la classe d'un prof par QR, lien ou code saisi, sans e-mail d'invitation. V1 100 % web, pas d'app étudiant, espace personnel seulement.

**État**
- Schéma (`ClassAccess`, `ClassRequest`, `ClassRequestStatus`) : déplacé dans `prisma/schemas/request.prisma`, migration de renommage `20270102010000_rename_class_code_to_class_access` + `rls/ClassAccess.sql` appliqués en base.
- Services `class-access` (ex `class-code`) et `class-request` : appliqués, types/API/contraintes régénérés (`db-objects.ts`, `db-constraints.ts`, `constants.ts`).
- Vérifié : `tsc --noEmit`, tests unitaires (`class-access/policy.unit.test.ts`), `api --check`.
- Non vérifié : ESLint, requêtes sur une vraie base, actions authentifiées.

**Tâche suivante : service orchestrateur `services/admission`** (plan validé dans `docs/tasks/task.2.md`)
Consulter un code (`getClassAccessByCode`), rejoindre (`joinClassAction`), accepter/refuser (`decideClassJoinAction`).
- La décision d'une demande y vit, avec l'inscription dans la même transaction (`decideClassRequest` reçoit `tx`).
- Réutiliser `ensureUserOrganization`, `createRoleSpecificEntity`, `enrollStudentInClass`, `reintegrateUserOrganization(tx, ...)`.
- Accès après acceptation par le prof : utiliser `updateUserAccess(studentUserId, ...)` en fusionnant avec les organisations de l'élève (`setUserAccess` écrirait sur le prof). Sans changer un espace actif existant.
- À l'acceptation : revérifier la classe active, l'année ouverte, le rôle et que l'élève n'est pas `SUSPENDED` (un code fermé n'empêche pas d'accepter).
- Ajouter `name`, `slug`, `type` de l'org au `classAccessScanSelect`.
- Invalider les caches après le commit.

**Règles métier (ordre validé dans `resolveClassScanOutcome`)**
- Un accès (`ClassAccess`) par classe, ouvert 15 jours puis fermé automatiquement.
- Ordre au scan :
  1. Refus : `CLOSED` (code fermé, classe inactive/supprimée, année clôturée) → `ROLE` (non-`STUDENT`) → `SUSPENDED` → `REJECTED`.
  2. Déjà traité : `ALREADY_PENDING` → `ALREADY_ENROLLED` (`enrollment === 'ACTIVE' && orgStatus !== 'INACTIVE'`).
  3. Demande : `REQUEST` avec `needsReview = requiresApproval || enrollment === 'ENDED' || orgStatus === 'INACTIVE'` → `PENDING` si `needsReview`, sinon `ACCEPTED`.
- `PENDING` ne crée ni appartenance ni inscription.

**Décisions actées**
1. Concurrence : ajouter `status: { not: 'REJECTED' }` au `where` de l'`upsert` dans `createClassRequest` (supporté par Prisma 7 `extendedWhereUnique`).
2. Membre `INACTIVE` : traité en `PENDING` même en mode auto ; réactivé par `reintegrateUserOrganization(tx, ...)` uniquement si le prof accepte.
3. Membre `SUSPENDED` : refusé au scan **et** à l'acceptation.
4. Validation avant première ouverture : l'UI ne montre le réglage qu'après la première ouverture du code.
5. Limite d'essais (rate-limit) : reportée (8 caractères sur 31 ≈ 853 milliards de codes, pas de brique existante).

**À vérifier pendant `services/admission`**
- Liste du prof : `PENDING` et `ACCEPTED` encore inscrits seulement, rafraîchie après un retrait fait ailleurs.
- Demande déjà traitée : message clair.

**Suite**
Page `/join/<code>` et saisie du code (conservé pendant l'inscription), UI prof, notifications.
