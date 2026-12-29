import "server-only";

// Sous-ensemble volontaire : ce qu'il faut à `grade` pour autoriser une saisie.
export { getEvaluation } from "./database";
export { authEvaluationAccess, getCourseWriteError } from "./access";
