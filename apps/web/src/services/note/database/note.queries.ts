// src/services/note/database/note.queries.ts
import { cacheLife, cacheTag } from "next/cache";

import { CACHE } from "@/cache/server/key";
import { prisma } from "@/lib/prisma";
import type { GetResourceNotesOutput } from "../validation";

/**
 * Notes d'un auteur sur une ressource, de la plus récente à la plus ancienne.
 * `userId` dans le where = confidentialité : personne d'autre ne les lit.
 */
export async function getResourceNotes(
  params: GetResourceNotesOutput & { orgId: string; userId: string },
) {
  "use cache";
  const { resourceType, targetId, orgId, userId } = params;
  cacheTag(CACHE.NOTE(orgId, userId));
  cacheLife(CACHE.NOTE.life);

  return prisma.note.findMany({
    where: { orgId, userId, resourceType, targetId, deletedAt: null },
    select: { id: true, content: true, createdAt: true, updatedAt: true },
    orderBy: { createdAt: "desc" },
  });
}
