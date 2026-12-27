Ordre proposé
#	Page web	Actions utilisées	Dans l'allowlist ?	Effort
1	/sessions (liste) + /sessions/[sessionId] (rapport)	getTeacherPastSessionsAction, getSessionReportAction	non, 2 à ajouter	M
2	/session (séance en cours)	getTeacherNextScheduleAction + startSessionAction, completeSessionAction, generateTokenAction	oui	S à M
3	/notifications	getNotifications, markAllRead…	oui	S
4	/attendance	getTeacherAttendanceOverviewAction	non, 1 à ajouter	S
5	/classes/[classId] (fiche)	getClassAction	non, 1 à ajouter	M
6	/classes/[classId]/students	getStudentsEnrollmentsAction	non	S
7	/classes/[classId]/courses puis /courses/[courseId]	getPersonalCoursesAction, getCourseDetailAction, getCourseScheduleAction	non, 3 à ajouter	L
8	/courses et /students (listes globales)	getPersonalCoursesAction, getTeacherCoursesAction, getEnrolledStudentsAction	non	S chacune, une fois #6 et #7 faits
9	Écritures : créer, renommer, archiver une classe ou un cours, /start	createClassAction, updateClassAction, removeClassAction, updatePersonalCourseAction, removeCourseAction…


B

chekin student sans code qr , depuis l app