### QR de classe valider

Ne code pas encore, j'approfondis le contexte

**Cas d'usage :**

* L'étudiant a déjà téléchargé et s'est inscrit à l'app (pas`orgId` de l'enseignant).
* L'étudiant est déjà dans l'org (orgId identique).
* Si l'étudiant n'a pas l'app, le scan l'envoie vers la plateforme de téléchargement (actuellement pas encore sur Play Store donc il ira sur une page du site web avec téléchargement auto si possible de l'APK, pas obligatoire que ce soit en auto c'est juste plus rapide, la page reste minimaliste et affiche un bouton télécharger au centre).

je crois que j ai lister les cas d usage qr code mais si j en ai oublier signale 

**Cas d'usage QR code ou situation éventuellement a gerer :**

* L'étudiant a déjà l'app, mais n'est pas connecté (ni inscrit).
* L'étudiant est déjà inscrit dans cette classe.
* L'étudiant a déjà une demande en `pending` pour cette classe.
* Le QR code est expiré ou désactivé.
* Une fois l'APK téléchargé et installé, l'étudiant doit re-scanner le QR code (ou saisir un code court) pour reprendre son inscription.

---

### Invitation via lien
on a deja la base :
    deliveryMethod?: 'email' | 'link', bien que pas encore branchée dans le parcours personnel

**Cas d'usage :**

* **Share WhatsApp :** l'étudiant clique dessus et rejoint la classe.
* **Notif / panel de gestion :** permet à l'enseignant (et plus tard à l'administration, en parcours classique) de gérer les inscriptions:

* **Mode auto valider:** permet à l'étudiant de rejoindre la classe automatiquement via le lien. Le panel servira alors juste à avoir un historique du nombre et des étudiants qui ont rejoint via le lien, et une action pour les retirer ou expirer le lien si besoin.
* **mode validation requier :** laisse en `pending` et nécessite la validation administrative / prof perso avant que l etudiant rejoin la classe.




plan prof UI . .
Emplacement : l'écran des étudiants de la classe (TClassRosterScreen, route classes/[classId]/invitation).
<  L3 Info
 Étudiants ‹ › Demandes ‹ › Invitations en attente
                          [ QR code ]  [ Inviter ]

* Vue 1, Étudiants : inchangée.
* Vue 2, Demandes : « Accepter », « Refuser », « Actualiser » et « Refusées (N) », qui ouvre le Sheet à droite.
* Vue 3, Invitations en attente : le contenu actuel.
* Panneau QR code : ouvrir ou fermer l'accès, QR en grand, code, « Copier le lien », validation et changement de code.

Le signal, le test et le changement serveur pour les refusées ne bougent pas. L'ancien ClassPendingPanel disparaît, et le panneau QR devient ClassAccessSheet.tsx.
HorizontalNavigator n'affiche pas les noms des vues. Je propose donc deux ajouts :

* Titre de la vue : une ligne sous le nom de la classe, avec « Demandes (2) » visible depuis les autres vues pour y aller d'un clic.
* Dernière vue : elle reste mémorisée en localStorage, ce qui demande les props index et onIndexChange sur HorizontalNavigator.

Demandes refusées

* « Refusées (N) » se trouve à côté des demandes en attente, seulement s'il y en a. Il ouvre un Sheet à droite reference :  avec « Accepter ».
* getClassRequests renvoie aussi les REJECTED, sauf les élèves inscrits entre-temps par une autre voie.
* L'acceptation passe par decideClassJoinAction, qui gère déjà REJECTED → ACCEPTED.

Fichiers

* services/admission : signal.ts, constants.ts, le test, et l'appel dans joinClassAction.
* class-request/database : ajout des refusées.
* hooks/data : use-class-access.ts, use-class-access-signal.ts, use-class-requests.ts.
* class-roster/ : ClassPendingPanel.tsx (les onglets), ClassAccessTab.tsx, RejectedRequestsSheet.tsx.
* TClassRosterScreen.tsx et cache/client/key.ts.



Plan du refetch
1. Émission : services/admission/signal.ts, calqué sur message/signal.ts
ts
// constants.ts
export const CLASS_ACCESS_SIGNAL_EVENT = 'wake'
export const CLASS_ACCESS_SIGNAL_TIMEOUT = 3_000
export const classAccessTopic = (classId: string) => `class-access:${classId}`

// signal.ts : emit() envoie httpSend(CLASS_ACCESS_SIGNAL_EVENT, {}), puis removeChannel
export function signalClassAccess(classId: string) {
  const task = () => emit(classId).catch(() => {})
  try { after(task) } catch { /* rattrapé au focus */ }
}
Dans joinClassAction, il est appelé seulement si outcome.kind === 'REQUEST', après l'invalidation du cache, pour que la relecture soit à jour.
2. Écoute : hooks/data/class-access/use-class-access-signal.ts, monté dans TClassRosterScreen
ts
let timer: ReturnType<typeof setTimeout> | undefined
const refresh = () => {
  timer ??= setTimeout(() => {
    timer = undefined
    queryClient.invalidateQueries({ queryKey: requestsKey })
    queryClient.invalidateQueries({ queryKey: enrollmentsKey })
  }, 400)
}
const channel = supabase
  .channel(classAccessTopic(classId))
  .on('broadcast', { event: CLASS_ACCESS_SIGNAL_EVENT }, refresh)
  .subscribe((status) => { if (status === 'SUBSCRIBED') refresh() })
return () => { clearTimeout(timer); supabase.removeChannel(channel) }

* Le minuteur n'est pas relancé à chaque ping, pour qu'un flux continu de scans ne repousse pas l'affichage.
* La relecture à SUBSCRIBED rattrape les pings perdus pendant une coupure.
* La liste des demandes aura refetchOnWindowFocus et un bouton « Actualiser ».
* Le canal est public et le ping vide : un faux ping ne provoque qu'une relecture.

3. Sous-onglet persisté
HorizontalNavigator gère son index en interne et n'affiche pas de barre d'onglets (ma maquette précédente était fausse sur ce point).

* Je lui ajoute deux props facultatives, index et onIndexChange.
* TClassRosterScreen enregistre l'identifiant du panneau (students, requests, invitations) avec useLocalStorage, plutôt qu'un numéro.
* Je propose une seule clé pour toutes les classes.
* Un compteur « 2 demandes » dans l'en-tête ouvrira le panneau, sinon le prof ne les verrait pas.

4. Test : un test unitaire du signal, comme message-signal.unit.test.ts.