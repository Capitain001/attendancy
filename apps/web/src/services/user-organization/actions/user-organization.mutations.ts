// src/services/user-organization/actions/user-organization.mutations.ts
//src/services/user-organization/database/user-organization.mutations.ts
"use server";

import { buildError } from '@/utils/server/error'
import * as v from "valibot";
import { authAccess } from "@/services/auth";
import { ERRORS } from "@/config";
import {
  suspendOrgUserSchema,
  activateOrgUserSchema,
  reintegrateUserOrganizationSchema,
  type SuspendOrgUserInput,
  type ActivateOrgUserInput,
  type ReintegrateUserOrganizationInput,
} from "../validation";
import { suspendOrgUser, activateOrgUser, reintegrateUserOrganization } from "../database";
import { logAuditAsync } from "@/services/audit";
import { revokeActiveOrganizationAccess } from "@/modules/user/access";

export async function suspendOrgUserAction(input: SuspendOrgUserInput) {
  const auth = await authAccess({ requiredRole: "DIRECTION" });
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(suspendOrgUserSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }

  // Garde métier : un user ne peut pas se suspendre lui-même depuis ce
  // panel — il perdrait l'accès à sa propre org sans personne côté produit
  // pour le réactiver (hors passage support).
  if (parsed.output.userId === user.id) {
    return { error: "Vous ne pouvez pas modifier votre propre statut." };
  }

  try {
    const result = await suspendOrgUser(parsed.output.userId, orgId);
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "UPDATE",
      resource: "USER_ORGANIZATION",
      resourceId: parsed.output.userId,
      actor: { name: user.name, email: user.email },
    });

    try {
      await revokeActiveOrganizationAccess({ userId: parsed.output.userId, orgId });
    } catch (error) {
      console.error("[suspendOrgUserAction] accès non coupé :", error);
      // `suspendOrgUser` exige un membre ACTIVE : la reprise passe par une réactivation
      return { error: "Membre suspendu, mais son accès en cours n’a pas été coupé. Réactivez-le puis suspendez-le à nouveau." };
    }

    return { data: result };
  } catch (error) {
    return buildError(error);
  }
}


export async function activateOrgUserAction(input: ActivateOrgUserInput) {
  const auth = await authAccess({ requiredRole: "DIRECTION" });
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(activateOrgUserSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }

    if (parsed.output.userId === user.id) {
    return { error: "Vous ne pouvez pas modifier votre propre statut." };
  }

  try {
    const result = await activateOrgUser(parsed.output.userId, orgId);
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "UPDATE",
      resource: "USER_ORGANIZATION",
      resourceId: parsed.output.userId,
      actor: { name: user.name, email: user.email },
    });
    return { data: result };
  } catch (error) {
    return buildError(error);
  }
}

// ⚠️ requiredRole repris à "DIRECTION" par cohérence, mais la réintégration
// d'un membre définitivement sorti est probablement une décision plus
// lourde qu'une suspension/activation — à reconsidérer (ADMIN uniquement ?)
// selon votre politique interne.
export async function reintegrateUserOrganizationAction(input: ReintegrateUserOrganizationInput) {
  const auth = await authAccess({ requiredRole: "DIRECTION" });
  if (!auth.data) return { error: auth.error };
  const { user, orgId } = auth.data;

  const parsed = v.safeParse(reintegrateUserOrganizationSchema, input);
  if (!parsed.success) {
    return { error: parsed.issues[0]?.message ?? "Données invalides" };
  }
    if (parsed.output.userId === user.id) {
    return { error: "Vous ne pouvez pas modifier votre propre statut." };
  }

  try {
    const result = await reintegrateUserOrganization(parsed.output.userId, orgId);
    logAuditAsync({
      userId: user.id,
      orgId,
      action: "UPDATE",
      resource: "USER_ORGANIZATION",
      resourceId: parsed.output.userId,
      actor: { name: user.name, email: user.email },
    });
    return { data: result };
  } catch (error) {
    return buildError(error);
  }
}