# Service `admission`

## Rôle
Orchestrateur sans modèle Prisma : un élève rejoint une classe par code (QR, lien, saisie), le prof accepte ou refuse.

## Fichiers
| Fichier | Rôle |
|---------|------|
| `actions/admission.queries.ts` | `getJoinableClassAction` |
| `actions/admission.mutations.ts` | `joinClassAction`, `decideClassJoinAction` |
| `database/admission.mutations.ts` | Transactions `joinClass`, `decideClassJoin` (primitives des services propriétaires) |
| `policy.ts` | `isClassOpenForEnrollment` |
| `validation.ts` | Code saisi et décision |
| `access.ts` | `grantStudentOrgAccess` (après commit, snapshot relu en base, sans changer l'espace actif ; rejette sans adhésion `ACTIVE`) |
| `invalidation.ts` | Caches touchés par une admission |
| `signal.ts` | Ping Realtime vide après une demande (`joinClassAction`) |
| `constants.ts` | Sujet, événement et délai du signal (client-safe) |

## Invariants
- L'ordre des règles de scan vit dans `class-request/policy.ts`.
- `PENDING` ne crée ni appartenance ni inscription.
- Décision et inscription dans la même transaction.
- `SUSPENDED` refusé au scan et à l'acceptation ; `INACTIVE` réactivé seulement à l'acceptation.
- Un code fermé n'empêche pas d'accepter ; une classe inactive ou une année clôturée, si.
- Accès non écrit après commit : un nouveau scan (code ouvert) le répare.
