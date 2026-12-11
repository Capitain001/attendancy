// Mise en page : volet gauche (en-tête, liste des canaux, navigation) + conversation ouverte.
// Mobile : un seul volet à la fois, la conversation entre avec une courte translation.
// Bureau : deux colonnes côte à côte.
import { createFileRoute, Outlet, useParams } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useChannels } from "@/hooks/data/channels/useChannels";
import { ChannelList } from "../../components/ChannelList";
import { ShellHeader, ShellNav } from "../../components/shell";
import { ConnectivityBar } from "../../components/network/ConnectivityBar";
import { api } from "@rpc-api";
import { GetChannelsDto } from "@attendancy/types";

export const Route = createFileRoute("/_app/channels")({
  component: ChannelsLayout,
});

// export const mockGetChannels:GetChannelsDto =[
//     {
//     id: "mock-channel-1",
//     createdAt: new(Date),
//     name: "group A",
//     type: "GROUP",
//     isPrivate: false,
//     classId:"string",
//     groupId: "string",
//     }
// ]

function ChannelsLayout() {
  const { channelId } = useParams({ strict: false });
  const { data, loading } = useChannels();
  return (
    <div className="flex min-h-0 flex-1 bg-chat-surface">
      <aside
        className={cn(
          "flex min-h-0 w-[var(--chat-sidebar-width)] shrink-0 flex-col border-r border-chat-divider max-md:w-full",
          channelId && "max-md:hidden",
        )}
      >
        <ShellHeader />
        {/* État de connexion toujours visible ; mène au panneau Réseau */}
        <ConnectivityBar />
        <div className="min-h-0 flex-1">
          {/* <pre>{JSON.stringify(data.items, null, 2)}</pre> */}
         <ChannelList channels={data.items} loading={loading} /> 

        </div>
        <ShellNav />
      </aside>
      {/* La conversation entre en glissant sur mobile ; sur bureau elle est toujours là */}
      <main
        className={cn(
          "min-w-0 flex-1",
          !channelId && "max-md:hidden",
          channelId && "chat-pane-in",
        )}
      >
        <Outlet />
      </main>
    </div>
  );
}
