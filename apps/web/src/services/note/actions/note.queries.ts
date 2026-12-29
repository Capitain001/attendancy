// src/services/note/actions/note.queries.ts
"use server";

import { buildError } from '@/utils/server/error'
import * as v from "valibot";

import { ERRORS } from "@/config";
import { authAccess } from "@/services/auth";
import { getResourceNotes } from "../database";
import { getResourceNotesSchema, type GetResourceNotesInput } from "../validation";

/** Notes de l'utilisateur courant sur une ressource. */
export async function getResourceNotesAction(input: GetResourceNotesInput) {
  const auth = await authAccess({ requiredRole: "TEACHER" });
  if (!auth.data) return { error: auth.error };
  const { orgId, user } = auth.data;

  const parsed = v.safeParse(getResourceNotesSchema, input);
  if (!parsed.success) return { error: parsed.issues[0]?.message ?? "Données invalides" };

  try {
    return { data: await getResourceNotes({ ...parsed.output, orgId, userId: user.id }) };
  } catch (error) {
    console.error("[getResourceNotesAction]", error);
    return buildError(error);
  }
}
