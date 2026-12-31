# Service `class-access`

## Rôle
Domaine propriétaire de `ClassAccess` : le code d'accès d'une classe (QR, lien, saisie manuelle), dans l'espace personnel.

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/class-access.queries.ts` | `getClassAccessAction` |
| `actions/class-access.mutations.ts` | Ouvrir, fermer, changer le code, activer la validation |
| `database/class-access.queries.ts` | `getClassAccess` (cache), `getClassAccessByCode` (scan, sans cache) |
| `database/class-access.mutations.ts` | `openClassAccess`, `closeClassAccess`, `renewClassAccess`, `setClassAccessApproval` |
| `policy.ts` | Flux d'ouverture et `isClassAccessOpen` |
| `utils.ts` | Génération du code et calcul de `openUntil` (serveur) |
| `join-link.ts` | `buildClassJoinUrl` (lien `/join/<code>`, client-safe) |
| `constants.ts` | Alphabet, longueur, durée d'ouverture |
| `validation.ts` | Schémas Valibot |
| `cache.ts` | `CLASS_ACCESS_CHANGED` |
| `server.ts` | Expose `getClassAccessByCode` |

## Invariants
- Un seul code par classe ; réouvrir conserve le code, seul `renewClassAccess` le change.
- `openUntil` n'est écrit que par le système (`null` = fermé), sans prolongation à l'usage.
- Actions : rôle `TEACHER`, organisation `PERSONAL`, `orgId` issu du token.
- `getClassAccessByCode` est la seule requête sans `orgId` : le code donne l'organisation. Le module appelant limite le nombre d'essais.
- Fermer, changer le code ou régler la validation supposent que l'accès a déjà été ouvert une fois.
