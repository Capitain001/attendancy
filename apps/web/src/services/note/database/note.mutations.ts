// src/services/note/database/note.mutations.ts
import { invalidateEvent } from "@/cache/server/graph";
import { prisma } from "@/lib/prisma";
import { tryConstraint } from "@/utils/server/prisma";
import type { CreateNoteOutput, UpdateNoteDataOutput } from "../validation";

type NoteOwner = { orgId: string; userId: string };

export async function createNote(data: CreateNoteOutput & NoteOwner) {
  const note = await tryConstraint(
    prisma.note.create({ data, select: { id: true } }),
  );
  await invalidateEvent("NOTE_CHANGED", data.orgId, data.userId);
  return note;
}

// Le where porte l'auteur : la note d'un autre est introuvable, sans lecture préalable
export async function updateNote(
  noteId: string,
  { orgId, userId }: NoteOwner,
  data: UpdateNoteDataOutput,
) {
  const note = await tryConstraint(
    prisma.note.update({
      where: { id: noteId, orgId, userId, deletedAt: null },
      data: { content: data.content },
      select: { id: true },
    }),
  );
  await invalidateEvent("NOTE_CHANGED", orgId, userId);
  return note;
}

/** Mise à la corbeille (réversible), purgée ensuite par le job de 90_note.sql. */
export async function removeNote(noteId: string, { orgId, userId }: NoteOwner) {
  const note = await tryConstraint(
    prisma.note.update({
      where: { id: noteId, orgId, userId, deletedAt: null },
      data: { deletedAt: new Date() },
      select: { id: true },
    }),
  );
  await invalidateEvent("NOTE_CHANGED", orgId, userId);
  return note;
}
