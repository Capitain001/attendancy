// src/services/note/validation.ts
import * as v from "valibot";

import { validateWithId } from "@/utils/server/validation";
import { NOTE_MAX_LENGTH, NOTE_TARGETS } from "./constants";

const content = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "La note est vide."),
  v.maxLength(NOTE_MAX_LENGTH, "La note est trop longue."),
);

// Ressource visée : pour une note STUDENT, targetId = Student.id
const target = {
  resourceType: v.picklist(NOTE_TARGETS, "Ressource invalide"),
  targetId: v.pipe(v.string(), v.uuid("ID invalide")),
};

export const getResourceNotesSchema = v.object(target);
export const createNoteSchema = v.object({ ...target, content });
export const updateNoteSchema = validateWithId("noteId", v.object({ content }));
export const removeNoteSchema = v.object({ noteId: v.pipe(v.string(), v.uuid("ID invalide")) });

export type GetResourceNotesInput = v.InferInput<typeof getResourceNotesSchema>;
export type GetResourceNotesOutput = v.InferOutput<typeof getResourceNotesSchema>;
export type CreateNoteInput = v.InferInput<typeof createNoteSchema>;
export type CreateNoteOutput = v.InferOutput<typeof createNoteSchema>;
export type UpdateNoteInput = v.InferInput<typeof updateNoteSchema>;
export type UpdateNoteDataOutput = v.InferOutput<typeof updateNoteSchema>["data"];
export type RemoveNoteInput = v.InferInput<typeof removeNoteSchema>;
