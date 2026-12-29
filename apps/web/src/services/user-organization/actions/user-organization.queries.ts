// src/services/user-organization/actions/user-organization.queries.ts
"use server";

import { buildError } from '@/utils/server/error'
import { authAccess } from "@/services/auth";
import { ERRORS } from "@/config";
import { getUserOrganizations } from "../database";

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
