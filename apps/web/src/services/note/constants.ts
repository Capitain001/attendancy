// src/services/note/constants.ts

/** Longueur maximale d'une note, en caractères. */
export const NOTE_MAX_LENGTH = 5000;

/** Ressources auxquelles une note peut être rattachée par ce service. */
export const NOTE_TARGETS = ["STUDENT"] as const;

export type NoteTarget = (typeof NOTE_TARGETS)[number];
