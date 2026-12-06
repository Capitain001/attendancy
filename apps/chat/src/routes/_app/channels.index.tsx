import { createFileRoute } from "@tanstack/react-router";
import { MessagesSquare } from "lucide-react";

export const Route = createFileRoute("/_app/channels/")({
  component: NoChannelSelected,
});

// Visible seulement sur bureau (sur mobile, ce volet est masqué tant qu'aucun canal n'est ouvert)
function NoChannelSelected() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-chat-row-active text-foreground/70">
        <MessagesSquare className="size-7" aria-hidden />
      </span>
      <p className="text-base font-medium text-foreground">Vos discussions</p>
      <p className="max-w-xs text-sm text-foreground/60">
        Choisissez un canal dans la liste pour afficher la conversation.
      </p>
    </div>
  );
}
