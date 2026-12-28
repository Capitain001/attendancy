# tache : cree la section presence de l enseignant 

## contexte :

nous evons ajouter des section dans: 
apps\web\src\components\teacher\students\StudentDetail.tsx


### details
Contact (vue par défaut  )
La vue actuelle sans les groupes, avec trois entrées : Présence, Évaluations, Suivi.

Présence

Le taux de présence sur la période, avec le nombre d’absences, de retards et d’absences excusées.
Les dernières séances : date, cours, statut, justifiée ou non.
Un signal en cas d’absences consécutives.
Un filtre par période, et par cours si tu en as plusieurs avec cet étudiant.

Évaluations

La moyenne pondérée par les coefficients.
La liste, de la plus récente à la plus ancienne : titre, type, date, note sur barème, coefficient.
Les cas particuliers visibles : absent, excusé, en attente de note.
Le commentaire de l’évaluation au clic, et plus tard la moyenne de la classe pour situer l’étudiant.

Suivi

Des notes datées, les plus récentes en premier, avec ajout, modification et suppression.
La date de création, et la mention « modifiée le » le cas échéant.
Éventuellement une catégorie : pédagogique, comportement, échange avec la famille.

remarques

Montrer un chiffre dès l’accueil. À côté de « Présence » le taux, à côté d’« Évaluations » la moyenne, ect . Sans cela, il faut ouvrir chaque section pour savoir s’il y a un problème.

note enseigant = Privées 

chaque section s affiche pleinenement 
[en tete ]: l enete affiche unqiement en justify between , {< ( chevron gauche) , nom section }

## memoire claude de la precedente session sur la tache

* Dépôt du projet : github.com/Capitain001/attendancy (branche main).
* Drawer StudentDetail (page teacher/students) à enrichir avec les infos essentielles (ex. taux de présence, accès aux notes) ; phase 1 : énumérer les besoins, sans coder.
* Fiche étudiant, essentiel retenu : contact (vue actuelle, sans les groupes), section présence, évaluations, suivi (notes datées et modifiables ; voir service et modèle note, et services/attendance/actions/analytics.ts, plus tard).
* Fiche étudiant : on commence par la section Présence (contact déjà acquis), d'abord planifiée ; fondations : services/attendance/actions/analytics.ts, policy.ts, modèles Prisma.

## session plan :
Une bonne partie de la présence existe déjà. Il manque surtout une lecture pour l’enseignant.

## Ce qu’on réutilise

- **`computeAttendanceRate`** (`policy.ts`) règle la question du taux : présents et retards comptent comme présents, et les absences excusées restent au dénominateur.
- **`completedScheduleWhere`** ne garde que les séances clôturées et validées.
- **`isAbsenteeism`** fournit le signal d’alerte (moins de 75 % sur au moins 4 séances). Je le préfère à une nouvelle règle sur les absences consécutives.
- **`getTeacherAttendanceOverview`** montre comment limiter la lecture aux séances de l’enseignant.

`getStudentAttendanceSummaryAction` ne convient pas : il est réservé à la direction, couvre toute l’organisation et ne liste que les absences.

## Contenu de la section

1. Le taux, avec le signal d’alerte s’il y a lieu.
2. Les compteurs : présences, retards, absences, excusées.
3. Le détail par cours, seulement s’il y en a plusieurs.
4. Les séances, de la plus récente à la plus ancienne : date, cours, statut, motif de justification.

## Plan

**1. Lecture (`database/analytics.ts`)**
Une seule requête, filtrée par étudiant, classe, séances de l’enseignant et `orgId`. Les taux et le détail par cours sont calculés à partir de ces lignes, donc changer de cours ne relance rien.

**2. Action (`actions/analytics.ts`)**
Rôle `TEACHER`, enseignant déduit du token. Forme de retour proposée :

```ts
{
  sessions: {
    scheduleId: string
    startTime: Date
    courseId: string
    courseName: string
    status: AttendanceStatus
    reason: string | null // justification approuvée
  }[]
}
```

**3. Hook**
`useStudentAttendance(studentId, classId)`, avec le cache client habituel.

**4. Interface**
- Un nouveau composant de fiche pour la page `teacher/students`, car `StudentDetail` sert aussi à d’autres écrans.
- Un fichier pour la vue contact et un pour la section présence, avec un chevron de retour.
- La page doit transmettre `classId` à la fiche, que le type `StudentEnrollment` actuel ne contient pas.
- Les états : chargement, erreur, aucune séance.

**5. Vérification**
Des tests sur le périmètre (un autre enseignant ne doit rien voir) et sur les séances non validées, puis la mise à jour du `CLAUDE.md` du service.


## NB:

la section ne montre que **tes séances** avec l’étudiant.


## visuel et filtre :

les section lier au cours auron un slecteur aus dessus d eux pour permetre de filtrer par cours si l etudant a plusieur cours avec l enseignant 

Contact
[ Tous les cours ▾ ]     ← visible seulement s’il y a au moins 2 cours
  Présence       82 %
  Évaluations    voir par cours
  Suivi          12 déc.
Un seul cours : aucun sélecteur, on voit directement les trois sections.
Plusieurs cours : un seul sélecteur sur l’accueil, appliqué aux sections. On choisit une fois, sans refiltrer dans chacune.
Présence : « Tous les cours » donne le taux global, avec le détail par cours à l’intérieur.
Évaluations : pas de moyenne globale, car elle mélangerait des matières différentes. On affiche une moyenne par cours.
Suivi : les notes concernent d’abord l’étudiant. Je rattacherais le cours de façon facultative, pour qu’une remarque générale reste visible quel que soit le filtre.

Si la fiche est ouverte depuis un cours, le sélecteur est déjà positionné sur ce cours.

