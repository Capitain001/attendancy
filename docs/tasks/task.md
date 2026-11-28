Tu as raison, c'est une erreur de mon patch de `local.tsx`. Le `sessionId` doit durer autant que le relais ouvert, pas autant que la page `/local`. Je ne code qu'après ton accord sur ce plan.

**Principe.** Le `sessionId` naît à l'ouverture de la séance, avec le jeton, et vit côté Rust avec le relais. `hub.current()` le renvoie, donc le lien et le QR restent identiques au retour sur la page, et même après un rechargement de la webview. Une fermeture suivie d'une réouverture en crée un nouveau.

Je ne le génère pas en Rust, pour ne pas ajouter la crate `uuid` : le jeton est déjà généré côté interface (`randomToken()`), et le `sessionId` suit le même chemin.

**Changements, fichier par fichier :**
1. **`lan.rs`**
   - `StartArgs` reçoit `session_id`.
   - `Session` le stocke.
   - `CurrentInfo` le renvoie, sous la clé `sessionId`.
   - Un test vérifie la désérialisation camelCase de `sessionId`.
2. **`HostLan.tsx` (types)**
   - `HubStartOptions` gagne `sessionId`, requis comme `token`.
   - `current()` renvoie `HubInfo & { token; sessionId }`.
   - `startOptions` s'écrit `Omit<HubStartOptions, 'token' | 'sessionId'>`.
3. **`HostLan.tsx` (composant)**
   - La prop `sessionId` disparaît.
   - `start()` génère `sessionId` à côté du jeton.
   - `Running` le contient.
   - Le lien utilise `running.sessionId`.
4. **`LanPanel.tsx`**
   - La prop `sessionId` disparaît.
   - La section « Ouvrir une séance » s'affiche dès que `hub` est présent.
5. **`local.tsx`**
   - Je retire le `useState(() => crypto.randomUUID())` et la prop `sessionId`.

`host.ts` (`tauriHub`) ne change pas : il transmet déjà les options et le résultat tels quels.

**Vérification à la main :**
- Ouvrir la séance, quitter `/local`, y revenir : même lien, même QR.
- Recharger l'app avec le relais ouvert : toujours le même lien.
- Fermer puis rouvrir la séance : un nouveau `sessionId`.

