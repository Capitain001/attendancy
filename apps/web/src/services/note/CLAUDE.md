# Service `note`

Notes privées d'un utilisateur, rattachées à une ressource (`resourceType` + `targetId`).
Seul `STUDENT` est géré (`targetId` = `Student.id`), utilisé par la fiche étudiant de l'enseignant.

| Fichier | Rôle |
|---------|------|
| `actions/` | Lire, créer, modifier, mettre à la corbeille (rôle `TEACHER`) |
| `database/` | Requêtes Prisma, internes au service |
| `validation.ts` | Schémas Valibot |
| `constants.ts` | Longueur maximale, ressources gérées |
| `cache.ts` | `NOTE_GRAPH` (tag par auteur) |

## Invariants
- Toute lecture et écriture filtre sur `orgId` et `userId` ; les lectures excluent la corbeille.
- À la création, la ressource visée doit appartenir à l'organisation.
- Aucun partage (`Share`) n'est créé ici.

⚠ Pour une nouvelle ressource : l'ajouter à `NOTE_TARGETS` et vérifier son appartenance dans `createNoteAction`.
