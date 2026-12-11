import { useCallback, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { registerCurrentDevice, useAuthUser } from "@attendancy/auth";
import { toPresenceUser } from "@attendancy/user";
import { ChatThread } from "@attendancy/ui";
import { chat } from "@attendancy/ui/styles/ui/chat";
import { useChat } from "@/hooks/chat/useChat";
import { useChatSync } from "@/modules/chat";
import { ANONYMOUS_NAME } from "@/hooks/chat/constants";
import { useChannels } from "@/hooks/data/channels/useChannels";
import { MESSAGE_MAX_LENGTH } from "@/services/message/constants";
import { getChannelLabel } from "../../components/ChannelList";

export const Route = createFileRoute("/_app/channels/$channelId")({
  component: ChannelPage,
});

function ChannelPage() {
  const { channelId } = Route.useParams();
  const authUser = useAuthUser();
  // Même identité tant que l'utilisateur ne change pas : le hook temps réel ne se réabonne pas
  const user = useMemo(
    () => (authUser ? toPresenceUser(authUser) : undefined),
    [authUser],
  );
  const { data } = useChannels();
  const chatState = useChat({ channelId, user });
  const sync = useChatSync();

  // Réparation proposée sur un message bloqué parce que le serveur ne connaît pas la clé de cet
  // appareil (base ou serveur changés depuis la connexion). Pas de passage par la page de
  // connexion : hors ligne elle est inutilisable, et se déconnecter efface les données locales.
  // Même enregistrement qu'à la connexion, déclenché ici à la demande de l'utilisateur.
  const fixDevice = useCallback(async () => {
    if (!authUser) return false;
    const result = await registerCurrentDevice(authUser.id);
    if (result === "registered") {
      toast.success("Appareil enregistré. Vos messages en attente vont partir.");
      // Sans attendre le prochain passage automatique du moteur d'envoi
      void sync?.engine.flush();
      return true;
    }
    toast.error(
      result === "keyMismatch"
        ? "Le serveur connaît une autre clé pour cet appareil. Voir l'onglet Compte."
        : "Enregistrement impossible pour l'instant. Vérifiez la connexion et réessayez.",
    );
    return false;
  }, [authUser, sync]);

  return (
    <ChatThread
      key={channelId}
      title={getChannelLabel(data.byId[channelId])}
      maxLength={MESSAGE_MAX_LENGTH}
      anonymousName={ANONYMOUS_NAME}
      {...chatState}
      fixDevice={fixDevice}
      leading={
        <Link to="/channels" aria-label="Retour aux discussions" className={chat.backLink}>
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
      }
    />
  );
}
