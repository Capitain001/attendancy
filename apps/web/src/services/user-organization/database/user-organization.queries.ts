// src/services/user-organization/database/user-organization.queries.ts
import { cacheTag, cacheLife } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { CACHE } from '@/cache/server/key'
import { buildOrganizationSnapshot } from "../helpers/organization-snapshot";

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

const ORGANIZATION_SELECT = { id: true, name: true, slug: true, logo: true, type: true } as const;
const PROFILE_SELECT = { id: true, orgId: true } as const;

// Une organisation active de l'utilisateur, sans cache ; null sans adhésion ACTIVE.
export async function getOrganizationSnapshot(userId: string, orgId: string) {
  const profile = { where: { orgId, deletedAt: null }, select: PROFILE_SELECT };

  const membership = await prisma.userOrganization.findUnique({
    where: { userId_orgId: { userId, orgId }, status: "ACTIVE", organization: { deletedAt: null } },
    select: {
      isResponsable: true,
      organization: { select: ORGANIZATION_SELECT },
      user: { select: { teacher: profile, student: profile, parent: profile, direction: profile } },
    },
  });

  return membership ? buildOrganizationSnapshot(membership) : null;
}

// Toutes les adhésions de l'utilisateur : affichage seulement, jamais écrit dans les métadonnées.
export function getUserOrganizationSummaries(userId: string) {
  const profile = { where: { deletedAt: null }, select: PROFILE_SELECT };

  return prisma.userOrganization.findMany({
    where: { userId, organization: { deletedAt: null } },
    orderBy: { createdAt: "asc" },
    select: {
      status: true,
      isResponsable: true,
      organization: { select: ORGANIZATION_SELECT },
      user: { select: { teacher: profile, student: profile, parent: profile, direction: profile } },
    },
  });
}

// Identifiant de l'espace personnel actif de l'utilisateur, sans cache.
export async function getUserPersonalOrganizationId(userId: string) {
  const membership = await prisma.userOrganization.findFirst({
    where: { userId, status: "ACTIVE", organization: { type: "PERSONAL", deletedAt: null } },
    select: { orgId: true },
  });
  return membership?.orgId ?? null;
}
