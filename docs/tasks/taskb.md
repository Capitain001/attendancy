Plan : section Présence de la fiche étudiant

Objectif : permettre à l'enseignant de voir si cet étudiant vient à ses cours, et ce qu'il a manqué récemment.

Périmètre
Inclus : la section Présence.
Plus tard : Évaluations, Suivi (notes privées) et « Voir plus » paginé sur les séances.
Retiré de cette étape : le filtre par période.

Règles métier
Seules tes séances avec l'étudiant, dans la classe et l'organisation courantes, sont prises en compte. L'enseignant est déduit du token.
Seules les séances clôturées et validées comptent (completedScheduleWhere).
Le taux suit computeAttendanceRate : un retard compte comme présent, une absence excusée reste au dénominateur.
Une absence justifiée porte le statut EXCUSED : aucune lecture des justifications.
Deux signaux sont conservés : isAbsenteeism (moins de 75 % sur au moins 4 séances) et 3 absences consécutives par cours. Un autre statut, dont « excusé », interrompt la série.

Contenu et affichage
Accueil (Contact) : le taux s'affiche à côté de « Présence ».
En-tête de section : chevron de retour et nom de la section, en justify-between.
Sélecteur de cours : sur l'accueil, visible à partir de 2 cours. Un cours est toujours sélectionné : le dernier choisi dans la classe (localStorage), sinon le premier. Pas d'option « Tous les cours ».
Sans cours : aucune section accessible (Présence) ; message « Aucun cours dans cette classe ».
Section : taux et nombre de séances, compteurs (présences, retards, absences, excusées), puis dernières séances (date, statut). Les alertes sont signalées en rouge.
États : chargement, erreur (avec Réessayer), aucune séance.

Données
Une seule lecture DB légère (getStudentTeacherAttendances) charge les présences validées de l'étudiant pour cet enseignant dans cette classe (volume borné : 1 étudiant × 1 enseignant × 1 classe), triées de la plus récente à la plus ancienne. Le calcul pur (buildTeacherStudentAttendance) en déduit compteurs, taux, 3 absences consécutives (hasConsecutiveAbsences) et dernières séances.
Les dernières séances affichées sont limitées à RECENT_SESSIONS_LIMIT (6) sur la vue active (cours sélectionné).
La liste des cours vient des cours de l'enseignant, pas des séances, via l'action existante getTeacherCoursesAction({ teacherId?, classId? }) (aucune nouvelle action getTeacherClassCoursesAction). Si teacherId est omis, il est déduit du token (rôle TEACHER) ; s'il diffère du token, rôle DIRECTION ou ADMIN requis.
getTeacherCourses filtre directement sur course.classId et pose aussi le tag cache CACHE.COURSE(orgId, classId) (ou CACHE.COURSE(orgId)) pour rester synchronisé avec COURSE_TEACHER_GRAPH.
Tous les cours sont chargés ensemble : changer de cours ne relance rien.
Compteurs, taux et alertes portent sur le cours sélectionné uniquement.

Types et hooks
Le DTO est généré automatiquement dans services/attendance/generated.types.ts via generate:types:svc -- attendance (GetStudentTeacherAttendancesDto), sans typage manuel.
Les hooks React Query importent depuis @/services/*/actions et font un narrowing strict (if ('error' in res) throw new Error(res.error)) pour ne jamais mettre en cache une erreur.

Étapes
Lecture DB : getStudentTeacherAttendances (attendance) + classId optionnel et cacheTag sur getTeacherCourses (course-teacher).
Actions : getTeacherStudentAttendanceAction (rôle TEACHER, enseignant déduit du token) + évolution de getTeacherCoursesAction({ teacherId?, classId? }) et adaptation de ses appelants.
Règle des absences consécutives (countTrailingAbsences) dans policy.ts et mapping pur buildTeacherStudentAttendance.
Hooks useTeacherStudentAttendance et useTeacherClassCourses, appelés par StudentDetail pour avoir le taux dès l'accueil.
Interface : prop classId sur StudentDetail, vues StudentContactView et StudentAttendanceSection dans des fichiers séparés.
Vérification : tests unitaires (policy, mapping pur, isolation enseignant et séances non validées sur getTeacherStudentAttendanceAction, déduction du token et garde-fou rôle sur getTeacherCoursesAction), régénération .api/ et generated.types.ts, api:check, check:ts et mise à jour des CLAUDE.md (attendance et course-teacher).
