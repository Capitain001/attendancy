// src/services/user-organization/actions/user-organization.queries.ts
"use server";

import { buildError } from '@/utils/server/error'
import { authAccess } from "@/services/auth";
import { ERRORS } from "@/config";
import { getUserInfo } from "@/modules/user";
import { getUserOrganizations, getUserOrganizationSummaries } from "../database";
import { buildOrganizationSnapshot } from "../helpers/organization-snapshot";

export async function getUserOrganizationsAction() {
  const auth = await authAccess();
  if (!auth.data) return { error: auth.error };
  const { orgId } = auth.data;

  try {
    return { data: await getUserOrganizations(orgId) };
  } catch (error) {
    return buildError(error);
  }
}

// Organisations de l'utilisateur courant : pas d'`authAccess`, il peut n'avoir aucune organisation active.
export async function getCurrentUserOrganizationsAction() {
  const user = await getUserInfo();
  if (!user?.id) return { error: ERRORS.AUTH.UNAUTHORIZED };

  try {
    const memberships = await getUserOrganizationSummaries(user.id);
    return {
      data: memberships
        .filter((membership) => membership.status === "ACTIVE")
        .map(buildOrganizationSnapshot),
    };
  } catch (error) {
    return buildError(error);
  }
}
