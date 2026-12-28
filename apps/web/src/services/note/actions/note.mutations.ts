// src/services/note/actions/note.mutations.ts
"use server";

import * as v from "valibot";

import { ERRORS } from "@/config";
import { authAccess } from "@/services/auth";
import { isStudentInOrg } from "@/services/student/server";
import { logAuditAsync } from "@/utils/server/audit";
import { createNote, removeNote, updateNote } from "../database";
import {
  createNoteSchema,
  removeNoteSchema,
  updateNoteSchema,
  type CreateNoteInput,
  type RemoveNoteInput,
  type UpdateNoteInput,
} from "../validation";

export async function createNoteAction(input: CreateNoteInput) {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const parsed = v.safeParse(createNoteSchema, input);
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? "Données invalides" };

  try {
    // Pas de FK sur la ressource visée : son appartenance à l'org est vérifiée ici
    if (!(await isStudentInOrg(parsed.output.targetId, orgId))) {
      return { error: "Étudiant introuvable." };
    }
    return { data: await createNote({ ...parsed.output, orgId, userId: user.id }) };
  } catch (error) {
    console.error("[createNoteAction]", error);
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function updateNoteAction(input: UpdateNoteInput) {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const parsed = v.safeParse(updateNoteSchema, input);
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? "Données invalides" };

  try {
    return {
      data: await updateNote(parsed.output.noteId, { orgId, userId: user.id }, parsed.output.data),
    };
  } catch (error) {
    console.error("[updateNoteAction]", error);
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}

export async function removeNoteAction(input: RemoveNoteInput) {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const parsed = v.safeParse(removeNoteSchema, input);
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? "Données invalides" };

  try {
    const note = await removeNote(parsed.output.noteId, { orgId, userId: user.id });
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "DELETE",
      resource: "NOTE",
      resourceId: note.id,
      actor: { name: user.name, email: user.email },
    });
    return { data: note };
  } catch (error) {
    console.error("[removeNoteAction]", error);
    return { error: error instanceof Error ? error.message : ERRORS.SERVER };
  }
}
