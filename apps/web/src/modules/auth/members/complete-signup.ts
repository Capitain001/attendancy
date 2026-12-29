// src/modules/auth/members/complete-signup.ts
//apps\web\src\modules\auth\members\complete-signup.ts

"use server";

import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { Action, Prisma, Resource, Role } from "@/generated/prisma/client";

import { prisma } from "@/lib/prisma";

import { getUserInfo } from "@/modules/user";
import { setUserAccess } from "@/modules/user/access";
import { injectRoleProfileId } from "@/modules/user/profile";

import {
  assignFunctionToUser,
  assignMultipleFunctionsToUser,
  createRoleSpecificEntity,
  enrollStudentInClass,
} from "./utils";
import { logAuditAsync } from "@/utils/server";
import { DatabaseInvitationDetails } from "@/types/invitation";
import { ensureUserOrganization } from "@/services/user-organization/database";
import { ensureParentRelation } from "@/services/parent-relation/server";

/* =========================
   TYPES
========================= */

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type InvitationRecord = Awaited<ReturnType<typeof fetchAndValidateInvitation>>;

/* =========================
   HELPERS
========================= */

/**
 * Charge l'invitation par son jeton et vérifie qu'elle est utilisable :
 * existante, non utilisée, non expirée, ET destinée à l'utilisateur connecté.
 *
 * Le jeton vient de `user_metadata` (modifiable par le client) : c'est l'égalité
 * entre `invitation.email` et l'email du compte connecté qui empêche d'accepter
 * l'invitation d'un autre.
 */
async function fetchAndValidateInvitation(token: string, userEmail: string) {
  const invitation = await prisma.invitation.findUnique({
    where: { token, status: "PENDING" },
    select: {
      id: true,
      email: true,
      details: true,
      orgId: true,
      resourceId: true,
      resourceType: true,
      expiresAt: true,
    },
  });

  if (!invitation) throw new AppError({ message: "Invitation non trouvée", code: ERROR_CODES.NOT_FOUND });
  if (invitation.expiresAt && invitation.expiresAt <= new Date()) {
    throw new AppError({ message: "Cette invitation a expiré", code: ERROR_CODES.BAD_REQUEST });
  }
  if (invitation.email.toLowerCase() !== userEmail.toLowerCase()) {
    throw new AppError({ message: "Cette invitation ne correspond pas à votre compte", code: ERROR_CODES.BAD_REQUEST });
  }

  return invitation;
}

function extractInvitationContext(invitation: InvitationRecord) {
  const details = invitation.details as DatabaseInvitationDetails;

  return {
    details,
    orgId: invitation.orgId,
    enrollment: {
      classId: invitation.resourceType === Resource.CLASS ? (invitation.resourceId ?? undefined) : undefined,
      groupIds: details.enrollment?.groupIds,
      parentEmail: details.enrollment?.parentEmail,
    },
    role: (details.role ?? "STUDENT") as Role,
    firstName: details.name?.split(" ")[0] || invitation.email.split("@")[0],
    lastName: details.name?.split(" ").slice(1).join(" ") || "",
    departmentId: details.organization?.departmentId,
  };
}

async function createUserInOrganization(
  tx: TransactionClient,
  params: {
    userId: string;
    email: string;
    firstName: string;
    lastName: string;
    orgId: string;
    role: Role;
    departmentId?: string;
  },
) {
  // tx.user.upsert
  const createdUser = await tx.user.upsert({
    where: { id: params.userId },
    create: {
      id: params.userId,
      email: params.email,
      firstName: params.firstName,
      lastName: params.lastName,
      status: "ACTIVE",
    },
    update: {}, // Ne rien mettre à jour si l'utilisateur existe déjà
  });

  // 2. Rattacher l'utilisateur à l'organisation (idempotent)
  await ensureUserOrganization(tx, {
    userId: createdUser.id,
    orgId: params.orgId,
    role: params.role,
  });

  // 3. Créer l'entité métier selon le rôle (Student, Teacher, Parent, etc.)
  const profile = await createRoleSpecificEntity(tx, createdUser.id, params.role, params.orgId, params.departmentId);

  return { createdUser, profile };
}

async function assignUserFunctions(
  tx: TransactionClient,
  params: {
    userId: string;
    orgId: string;
    details: DatabaseInvitationDetails;
  },
) {
  // 1. Assigner la fonction principale
  await assignFunctionToUser(tx, params.userId, params.orgId, params.details.function, params.details.invited_by?.id);

  // 2. Assigner les fonctions supplémentaires pour la direction
  const additionalFunctions = params.details.additionalFunctions;
  if (params.details.role === "DIRECTION" && Array.isArray(additionalFunctions) && additionalFunctions.length > 0) {
    await assignMultipleFunctionsToUser(
      tx,
      params.userId,
      params.orgId,
      additionalFunctions,
      params.details.invited_by?.id,
    );
  }
}

// ✅ CHANGÉ: logAudit → logAuditAsync (asynchrone)
function logSignupAudit(params: {
  userId: string;
  invitationId: string;
  invitationEmail: string;
  orgId: string;
  details: DatabaseInvitationDetails;
  departmentId?: string;
}) {
  logAuditAsync({
    userId: params.userId,
    action: Action.CREATE, // ou "CREATE" si le type l'accepte
    resource: Resource.USER, // ou "USER" si le type l'accepte
    resourceId: params.invitationId,
    orgId: params.orgId, // ✅ CHANGÉ: ajout de orgId
    details: {
      email: params.invitationEmail,
      name: params.details.name,
      role: params.details.role,
      function: params.details.function,
      departmentId: params.departmentId,
      invited_by: params.details.invited_by,
      invitationId: params.invitationId,
      action_type: "ACCEPT_INVITATION",
    },
  });
}

/* =========================
   ACTION
========================= */

// ✅retour { data: {...} } | { error: string }
export async function completeSignup(): Promise<
  { data: { userId: string; profileId: string | undefined } } | { error: string }
> {
  try {
    // 1. Vérifier l'authentification et le token d'invitation
    const user = await getUserInfo();
    if (!user?.id || !user.email) throw new AppError({ message: "Utilisateur non authentifié", code: ERROR_CODES.UNAUTHORIZED });
    if (!user.invitationToken) throw new AppError({ message: "Token d'invitation non trouvé", code: ERROR_CODES.NOT_FOUND });
    const userId = user.id;

    // 2. Valider l'invitation en base (jeton + correspondance avec l'email du compte)
    const invitation = await fetchAndValidateInvitation(user.invitationToken, user.email);
    const { details, enrollment, orgId, role, firstName, lastName, departmentId } =
      extractInvitationContext(invitation);

    const { profileId, createdUserId } = await prisma.$transaction(async (tx) => {
      // 3. Créer l'utilisateur et son entité métier
      const { createdUser, profile } = await createUserInOrganization(tx, {
        userId,
        email: invitation.email,
        firstName,
        lastName,
        orgId,
        role,
        departmentId,
      });

      // 4. Assigner les fonctions
      await assignUserFunctions(tx, {
        userId: createdUser.id,
        orgId,
        details,
      });

      // 4.bis Parent externe (P-18 B) : matérialiser le lien parent→étudiant.
      if (role === "PARENT" && details.parentLink?.studentId && profile?.id) {
        await ensureParentRelation(tx, {
          parentId: profile.id,
          studentId: details.parentLink.studentId,
          relation: details.parentLink.relation || "Parent",
          orgId,
        });
      }

      // 4.ter Student enrollment : inscription à la classe pour laquelle il est invité.
      if (role === "STUDENT" && profile?.id) {
        await enrollStudentInClass(tx, profile.id, enrollment);
      }

      // 5. Marquer l'invitation comme utilisée
      const acceptedAt = new Date();
      try {
        await tx.invitation.update({
          where: {
            id: invitation.id,
            status: "PENDING",
            OR: [{ expiresAt: null }, { expiresAt: { gt: acceptedAt } }],
          },
          data: {
            status: "ACCEPTED",
            usedAt: acceptedAt,
            userId: createdUser.id,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          throw new AppError({ message: "Invitation déjà traitée ou expirée", code: ERROR_CODES.CONFLICT });
        }
        throw error;
      }

      return {
        profileId: profile?.id,
        createdUserId: createdUser.id,
      };
    });

    // 6. Poser l'accès (app_metadata) depuis la ligne Invitation : role, function et
    //    organisation viennent de la base, jamais des metadata de l'invité.
    //    L'id de l'organisation est forcé à `invitation.orgId` (valeur de la base).
    const organization = injectRoleProfileId({ ...details.organization, id: orgId }, role, profileId);
    const current = await getUserInfo({ refresh: true });

    await setUserAccess({
      role,
      function: details.function,
      status: "ACTIVE",
      organization,
      organizations: [...(current?.organizations ?? []).filter((org) => org.id !== orgId), organization],
    });

    // 7. Logger l'audit — maintenant asynchrone
    logSignupAudit({
      userId: createdUserId,
      invitationId: invitation.id,
      invitationEmail: invitation.email,
      orgId,
      details,
      departmentId,
    });

    // ✅ retour structuré avec data
    return { data: { userId: createdUserId, profileId } };
  } catch (error) {
    console.error("Erreur lors de la finalisation de l'inscription:", error);
    // ✅ retour structuré avec error
    return {
      error: error instanceof Error ? error.message : "Erreur inconnue",
    };
  }
}
