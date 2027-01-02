// src/modules/user/access.ts
// Écritures d'accès (app_metadata). Module serveur uniquement : aucune fonction ici
// ne doit être appelable depuis le navigateur, sinon un client pourrait s'attribuer
// n'importe quel rôle ou organisation.
// Pour les champs de profil (name, avatar_url...), voir update.ts.

import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import "server-only";

import type { AppMetadataPatch } from "@/types/user";
import type { AppMetadata, UserStatus } from "@attendancy/user";
import { createAdminClient, createClient } from "@/utils/supabase/server";

import { getOrganizationSnapshot } from "@/services/user-organization/server";
import { getUserInfo } from "./userInfo";
import { CacheInvalidation } from "./cache/operations";

/* =========================
   ÉCRITURE DES CLÉS D'ACCÈS
========================= */

/**
 * Écrit des clés d'accès dans `app_metadata` d'un utilisateur cible (client admin).
 * Seules les clés de `APP_METADATA_KEYS` sont typables ; `null` supprime une clé.
 *
 * Fusion au 1er niveau : les clés non fournies sont conservées.
 * TODO : à confirmer par le test fusion/remplacement (étape 0), sinon lire puis fusionner.
 *
 * Ne rafraîchit ni le cache ni le JWT de la cible (utiliser `setUserAccess` pour soi-même).
 * Throw en cas d'erreur : une écriture d'accès échouée ne doit jamais passer inaperçue.
 *
 * @example
 * await updateUserAccess(inviteeId, { role: "TEACHER", status: "ACTIVE", organization })
 */
export async function updateUserAccess(
  targetUserId: string,
  patch: AppMetadataPatch,
){
  const supabase = await createClient();
  const { error } = await supabase.auth.admin.updateUserById(targetUserId, {
    app_metadata: patch,
  });
  if (error) throw error;

  CacheInvalidation.onUserUpdate(targetUserId);
}

/**
 * Écrit des clés d'accès pour l'utilisateur courant (identité issue de la session,
 * jamais d'un paramètre) puis invalide son cache applicatif.
 *
 * Utilisé après une décision serveur : switch de profil, changement d'organisation,
 * création d'organisation, acceptation d'invitation.
 * La nouvelle valeur sera relue à la prochaine requête. Ne pas rappeler
 * `getUserInfo({ refresh: true })` ici : `React.cache` peut réutiliser la lecture
 * faite avant l'écriture et remettre l'ancienne valeur dans le cache LRU.
 * Le JWT garde ses anciens claims jusqu'au prochain refresh de session.
 *
 * @throws si l'utilisateur n'est pas authentifié ou si l'écriture échoue
 *
 * @example
 * await setUserAccess({ role, organization })
 */
export async function setUserAccess(patch: AppMetadataPatch) {
  const current = await getUserInfo();
  if (!current?.id) throw new AppError({ message: "Utilisateur non trouvé", code: ERROR_CODES.NOT_FOUND });

  await updateUserAccess(current.id, patch);
}

/* =========================
   SYNCHRONISATION DU PROFIL DE RÔLE
========================= */

/**
 * Resynchronise le snapshot de l'organisation active (`organization`) dans les
 * metadata d'accès depuis la base (tous les IDs de profils actifs pour `orgId`).
 * - `organization` : relu via `getOrganizationSnapshot` (adhésion ACTIVE requise)
 * - `status`       : optionnel (ex. "ACTIVE" après acceptation d'invitation)
 *
 * Réservée au serveur : `status` ne doit jamais venir du client.
 *
 * @throws si l'utilisateur n'est pas authentifié ou sans adhésion ACTIVE : rien n'est écrit
 */
export async function syncUserOrganizationProfile({
  orgId,
  status,
}: {
  orgId: string;
  status?: UserStatus;
}) {
  const currentUser = await getUserInfo();
  if (!currentUser?.id) {
    throw new AppError({ message: "Utilisateur non trouvé", code: ERROR_CODES.NOT_FOUND });
  }

  const organization = await getOrganizationSnapshot(currentUser.id, orgId);
  if (!organization) {
    throw new AppError({ message: "Aucune adhésion active à cette organisation", code: ERROR_CODES.NOT_FOUND });
  }

  await updateUserAccess(currentUser.id, { organization, ...(status && { status }) });
}

/**
 * Coupe l'accès en cours d'un membre qui n'est plus actif dans `orgId` (désactivation, suspension).
 * Retire `organization` seulement si c'est son organisation active ; sinon rien n'est écrit.
 * `status` décrit le compte entier : il n'est pas touché.
 *
 * @throws si la lecture ou l'écriture échoue : l'accès n'est alors pas coupé
 */
export async function revokeActiveOrganizationAccess({
  userId,
  orgId,
}: {
  userId: string;
  orgId: string;
}) {
  const access = await getUserAccess(userId);
  if (access.organization?.id !== orgId) return;

  await updateUserAccess(userId, { organization: null });
}

/** Lit les accès (`app_metadata`) d'un utilisateur cible, avant une fusion. */
export async function getUserAccess(targetUserId: string) {
  const supabase = await createAdminClient();
  const { data, error } = await supabase.auth.admin.getUserById(targetUserId);
  if (error) throw error;

  return data.user.app_metadata as AppMetadata;
}
