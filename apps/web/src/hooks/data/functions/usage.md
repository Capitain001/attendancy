## Hook `useFonctions`

file: [useFonctions.ts](/apps/web/src/hooks/data/functions/useFonctions.ts)

Hook CRUD des fonctions (rôles/postes), construit sur le même pattern que `useClasses` :

- Gestion CRUD via `useCrudEntity`
- Helpers `toFetchFn`, `toCreateFn`, `toUpdateFn`, `toDeleteFn` (convention **V2** : actions serveur au format `{ data } | { error }`)
- Actions importées depuis `@/services/function/actions`
- Types : `CreateFunctionInput` et `UpdateFunctionInput`
- Messages de succès/erreur en français
- Exporté depuis `src/hooks/data/index.ts`

### Options

| Option      | Type      | Description                                                                 |
| ----------- | --------- | --------------------------------------------------------------------------- |
| `isMain`    | `boolean` | Filtre serveur : seulement les fonctions principales. Fait partie de la clé de cache. |
| `staleTime` | `number`  | Durée de fraîcheur du cache (défaut : 5 min).                               |
| `enabled`   | `boolean` | Désactive le fetch tant que `false`.                                        |

### Valeurs retournées

`data.items` / `data.byId`, `loading`, `refreshing`, `error`, `refetch`, ainsi que :
`create` / `isCreating` / `createError`, `update` / `isUpdating` / `updateError`, `delete` / `isDeleting` / `deleteError`.
`create`, `update` et `delete` sont tous awaitables (`mutateAsync`).

### Utilisation

```tsx
const { data, create, update, delete: deleteFunction, loading } = useFonctions();

// Créer : _count.users est mis à 0 dans le cache automatiquement
await create({ name: "Directeur", description: "Direction", isMain: true });

// Mettre à jour : data peut être partiel (seuls les champs à changer)
await update({ id: "function-123", data: { name: "Directeur Général" } });

// Supprimer
await deleteFunction("function-123");
```

### Filtrer par type de fonction

```tsx
// Seulement les fonctions "principales"
const { data, loading } = useFonctions({ isMain: true });
```

Chaque valeur de `isMain` a son propre cache (clé `["functions", { isMain }]`) :
`useFonctions()` et `useFonctions({ isMain: true })` ne s'écrasent pas, et les
insertions/mises à jour optimistes ne touchent que la liste correspondante.

### Détails d'implémentation

- **`update`** : le hook expose `update({ id, data })`. Côté action, `toUpdateFn(updateFunctionAction, "functionId")` appelle
  `updateFunctionAction({ functionId: id, data })`. Le payload est **toujours imbriqué sous `data`**, jamais étalé à plat avec l'id (ancien format `{ functionId, ...data }` supprimé). Aucun générique explicite ni lambda à écrire.
- **`create` et `_count`** : `createFunctionAction` ne renvoie pas `_count` (une fonction neuve a 0 utilisateur). `createDefaults: { _count: { users: 0 } }` complète le cache local. Si le serveur renvoie un jour `_count`, sa valeur prime.
- **`update` et champs partiels** : l'action ne renvoie que les champs modifiés (+ `id`). Le cache fusionne, par priorité croissante : item existant → `data` envoyée par l'UI → retour serveur. L'UI reflète donc le changement immédiatement, même si le serveur ne renvoie que l'id.
- **Gestion des erreurs** : les helpers `to*Fn` convertissent tout `{ error }` en exception (`throw new Error(error)`). Conséquences :
  - un `{ error }` (ex. `"Not authenticated"`) ne remplace jamais les données en cache : React Query conserve la dernière valeur valide, y compris offline avec `persistClient` ;
  - les mutations affichent un `toast.error` avec le message d'erreur (ou `messages.error` en repli) ;
  - un `NetworkError` du client RPC est propagé tel quel.
- **Compatibilité RPC (desktop/teacher)** : le hook ne dépend que de `@/services/function/actions` (remplacé par le stub RPC côté Vite) et de types. Chaque action est appelée avec **un seul argument objet** (`{ isMain }`, `{ functionId, data }`), comme l'exige le transport RPC.