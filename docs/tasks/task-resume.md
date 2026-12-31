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