// src/services/course-teacher/server.ts
import "server-only";

// Sous-ensemble volontaire (pas d'export *) : lectures autorisées aux autres modules serveur.
export { isCourseTeacher } from "./database";
