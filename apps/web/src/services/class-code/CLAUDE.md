# Service `class-code`

## Rôle
Domaine propriétaire de `ClassCode` : le code d'accès d'une classe (QR, lien, saisie manuelle), dans l'espace personnel.

## Fichiers

| Fichier | Rôle |
|---------|------|
| `actions/class-code.queries.ts` | `getClassCodeAction` |
| `actions/class-code.mutations.ts` | Ouvrir, fermer, changer le code, activer la validation |
| `database/class-code.queries.ts` | `getClassCode` (cache), `getClassCodeByCode` (scan, sans cache) |
| `database/class-code.mutations.ts` | `openClassCode`, `closeClassCode`, `renewClassCode`, `setClassCodeApproval` |
| `policy.ts` | Flux d'ouverture et `isClassCodeOpen` |
| `utils.ts` | Génération du code et calcul de `openUntil` (serveur) |
| `constants.ts` | Alphabet, longueur, durée d'ouverture |
| `validation.ts` | Schémas Valibot |
| `cache.ts` | `CLASS_CODE_CHANGED` |
| `server.ts` | Expose `getClassCodeByCode` |

## Invariants
- Un seul code par classe ; réouvrir conserve le code, seul `renewClassCode` le change.
- `openUntil` n'est écrit que par le système (`null` = fermé), sans prolongation à l'usage.
- Actions : rôle `TEACHER`, organisation `PERSONAL`, `orgId` issu du token.
- `getClassCodeByCode` est la seule requête sans `orgId` : le code donne l'organisation. Le module appelant limite le nombre d'essais.
- Fermer, changer le code ou régler la validation supposent que l'accès a déjà été ouvert une fois.
