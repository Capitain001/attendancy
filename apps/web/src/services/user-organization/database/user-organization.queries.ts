// src/services/user-organization/database/user-organization.queries.ts
import { cacheTag, cacheLife } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { CACHE } from '@/cache/server/key'

export async function getUserOrganizations(orgId: string) {
  "use cache";
  cacheTag(CACHE.USER_ORGANIZATION(orgId));
  cacheLife(CACHE.USER_ORGANIZATION.life);
  // TODO: select explicite — pas de findMany({}) sans select
  return prisma.userOrganization.findMany({
    where: { orgId },
    select: { id: true },
  });
}

export async function isOrgMember(userId: string, orgId: string): Promise<boolean> {
  const count = await prisma.userOrganization.count({
    where: { userId, orgId },
  });
  return count > 0;
}

// Rôle et statut du membre, sans cache ; null si l'utilisateur n'est pas membre.
export function getUserMembership(
  client: Pick<Prisma.TransactionClient, "userOrganization">,
  { userId, orgId }: { userId: string; orgId: string },
) {
  return client.userOrganization.findUnique({
    where: { userId_orgId: { userId, orgId } },
    select: { role: true, status: true },
  });
}
