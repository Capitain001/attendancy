// src/components/teacher/students/note-date.ts

export const formatNoteDate = (date: Date) =>
    new Date(date).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

// Écart en millisecondes sous lequel création et mise à jour sont la même écriture
const EDIT_TOLERANCE = 1000;

export const isEdited = ({ createdAt, updatedAt }: { createdAt: Date; updatedAt: Date }) =>
    new Date(updatedAt).getTime() - new Date(createdAt).getTime() > EDIT_TOLERANCE;
