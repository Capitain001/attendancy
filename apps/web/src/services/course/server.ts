// src/services/course/server.ts
import "server-only";

// Sous-ensemble volontaire (pas d'export *) : lectures autorisées aux autres modules serveur.
export { isCourseInOrg, isCourseTermLocked } from "./database";
