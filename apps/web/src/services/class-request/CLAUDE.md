# Service `class-request`

## Rôle
Domaine propriétaire de `ClassRequest` : la demande d'accès d'un utilisateur à une classe.

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/class-request.queries.ts` | `getClassRequestsAction` |
| `database/class-request.queries.ts` | `getClassRequests` (cache) |
| `database/class-request.mutations.ts` | `createClassRequest`, `decideClassRequest` (avec `tx`) |
| `policy.ts` | Flux métier, `resolveClassScanOutcome`, `DECIDABLE_FROM` |
| `types.ts` | DTOs et données des primitives |
| `validation.ts` | Schéma Valibot de la liste |
| `cache.ts` | `CLASS_REQUEST_CHANGED` |
| `server.ts` | Expose les deux primitives |

## Invariants
- Une ligne par couple classe et utilisateur, réutilisée.
- Les primitives avec `tx` n'invalident pas le cache : l'appelant déclenche `CLASS_REQUEST_CHANGED` après le commit.
- Aucune action d'écriture ici : créer et décider passent par `admission`, pour que l'inscription soit dans la même transaction.
- L'appelant de `createClassRequest` passe d'abord par `resolveClassScanOutcome` : la primitive réécrit la ligne sans contrôler son statut.

## Liste du prof
- `getClassRequests` rend les `PENDING` et `REJECTED` (hors élèves déjà inscrits et actifs) et les `ACCEPTED` encore inscrits.
- Au scan, une inscription active prime sur `REJECTED` et `PENDING`.
