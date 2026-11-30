// src/hooks/data/messages/useMessages.ts
"use client";

import { useCrudEntity } from "@/hooks/entity/useCrudEntity";
import { toFetchFn, toCreateFn, toUpdateFn, toDeleteFn } from "@/hooks/entity/actionHelpers";
import {
  getMessagesAction,
  createMessageAction,
  updateMessageAction,
  removeMessageAction,
} from "@/services/message/actions";
import type {
  GetMessagesDto,
  CreateMessageInput,
  UpdateMessageDataInput,
} from "@attendancy/types";
import {
  messageEntityPatch,
  mapMessageUser,
  type MessageUser,
} from "./utils";
import { useOlderMessages } from "./useOlderMessages";
import { reconcileMessages } from "@/hooks/chat/reconcile";

export type { MessageUser } from "./utils";

interface UseMessagesOptions {
  channelId: string;
  user?: MessageUser;
  staleTime?: number;
  enabled?: boolean;
}

/**
 * Hook CRUD léger pour les messages du canal identifié par `channelId`.
 *
 * - fetch : récupère les messages du canal
 * - create : envoie un message ; son `id` est fourni par le client pour
 *   permettre les rejeux idempotents, tandis que l'utilisateur est résolu côté serveur
 * - update : modification du contenu d'un message, via `update({ id, data })`
 * - delete : suppression logique d'un message (par id)
 *
 * @example
 * ```tsx
 * const channelId = "channelId_uuid";
 * const { data, loading, create, update, delete: deleteMessage } = useMessages({
 *   channelId,
 *   staleTime: 30_000,
 * });
 *
 * // Créer un message
 * const createdAt = new Date().toISOString();
 * await create({
 *   id: crypto.randomUUID(),
 *   createdAt,
 *   channelId,
 *   content: "Hello team!",
 * });
 *
 * // Mettre à jour un message existant (un seul objet { id, data })
 * await update({ id: "message-id", data: { content: "Message édité" } });
 *
 * // Supprimer un message
 * await deleteMessage("message-id");
 * ```
 *
 * @example Usage avancé : exploiter le retour et gérer l'échec
 * ```tsx
 * // `update` et `delete` rejettent en cas d'échec. Le toast d'erreur est déjà
 * // affiché par le hook : le catch sert seulement à adapter le flux (ex: retourner false).
 * try {
 *   // Retourne l'item partiel confirmé par le serveur (ex: editedAt, content validé)
 *   const updated = await update({ id: "message-id", data: { content: "Message édité" } });
 *   if (updated.editedAt) {
 *     // ex: diffuser l'édition aux autres clients
 *   }
 * } catch {
 *   // échec déjà notifié à l'utilisateur
 * }
 * ```
 */
export function useMessages({ channelId, user, staleTime, enabled }: UseMessagesOptions) {
  const fetchFn = toFetchFn(getMessagesAction, { channelId });
  const create = toCreateFn(createMessageAction);
  const update = toUpdateFn(updateMessageAction, "messageId");
  const removeMessage = toDeleteFn(removeMessageAction);

  const createDefaults = mapMessageUser(user);

  const entity = useCrudEntity<GetMessagesDto[number], CreateMessageInput, UpdateMessageDataInput>({
    entityName: "messages",
    initialParams: { channelId },
    fetchFn,
    staleTime,
    enabled,
    reconcileOnRefetch: reconcileMessages,
    crud: {
      create,
      createDefaults,
      toEntityPatch: messageEntityPatch,
      update,
      delete: removeMessage,
      messages: {
        create: "Message envoyé",
        update: "Message modifié",
        delete: "Message supprimé",
        error: "Une erreur est survenue",
      },
    },
  });

  const older = useOlderMessages({
    channelId,
    items: entity.data?.items ?? [],
    updateItems: entity.updateItems,
  });

  return { ...entity, ...older };
}
