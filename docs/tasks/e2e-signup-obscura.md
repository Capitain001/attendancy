# Spec E2E — Parcours Signup & `/join/<code>` (Obscura / Playwright CDP)

## Objectif
Valider de bout en bout les parcours d'inscription et d'accès par code classe (zones les plus sensibles aux régressions : cookies, JWT `app_metadata`, redirections `next`, callback Supabase) avec un navigateur headless léger (**Obscura** via CDP + Playwright).

## Prérequis
- App web lancée en local (`http://localhost:3000`).
- Variables d'environnement accessibles au runner (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`).
- **Isolation des données** :
  - Utiliser des emails jetables uniques par run (ex. `e2e+<timestamp>@attendancy.test`).
  - Auto-confirmer ou récupérer le lien de confirmation via `supabase.auth.admin` (évite de dépendre d'une boîte mail réelle).
  - Nettoyer les utilisateurs/inscriptions de test dans `afterEach` / `afterAll`.

---

## Scénarios à couvrir

### 1. Signup élève depuis `/join/<code>` (mode entrée automatique)
**Précondition** : une classe de test avec un `ClassAccess` ouvert (`requiresApproval = false`, `openUntil > now`).

1. Ouvrir `/join/<code>` sans session.
2. Vérifier l'affichage de `JoinClassSignInPrompt` (« Se connecter », « Créer un compte »).
3. Cliquer sur **« Créer un compte »** → vérifier que l'URL contient `?next=/join/<code>`.
4. Remplir et soumettre le formulaire d'inscription.
5. Confirmer le compte / passer par `/auth/callback?next=/join/<code>`.
6. **Assertion clé** : l'utilisateur revient sur `/join/<code>` (et **non** sur `/auth/org/info`).
7. Vérifier que le nom de la classe et de l'établissement s'affichent (`JoinClassCard`).
8. Cliquer sur **« Rejoindre »**.
9. Vérifier le message **« Inscription réussie. »** et la présence du lien **« Accéder à mon espace »** (`/auth/redirect`).
10. Cliquer sur **« Accéder à mon espace »** → vérifier que le JWT a bien été rafraîchi et que l'élève arrive dans son espace (pas de boucle sur `/auth/org/info`).

### 2. Signup élève depuis `/join/<code>` (mode validation prof)
**Précondition** : `ClassAccess` ouvert avec `requiresApproval = true`.

1. Même parcours 1 → 8.
2. Vérifier le message **« Demande envoyée au professeur. »**.
3. Vérifier que le lien **« Accéder à mon espace »** n'est **pas** affiché (l'élève n'a pas encore d'organisation active).
4. Vérifier que la demande apparaît côté prof (`PENDING`).

### 3. Signup prof solo (`/auth/signup/personal`)
1. Ouvrir `/auth/signup/personal` sans `next`.
2. Créer un compte et confirmer l'email.
3. Compléter l'initialisation de l'espace personnel.
4. Vérifier l'arrivée sur le dashboard prof sans erreur ni boucle de redirection.

### 4. Sécurité de `next` (open redirect)
1. Ouvrir `/auth/login?next=/\evil.com` (et `?next=//evil.com`, `?next=https://evil.com`).
2. Se connecter avec un compte existant.
3. Vérifier que la redirection reste sur `localhost:3000` (jamais hors origine).

---

## Critères de validation
- 4/4 scénarios verts via Obscura (CDP).
- Zéro utilisateur de test résiduel en base après exécution.
- Temps total d'exécution < 15 s.
