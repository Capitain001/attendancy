//apps/chat/src/components/network/LayersSummary.tsx
import type { ReactNode } from "react";
import { Cable, Globe, Radio, Server } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConnectivity } from "./useConnectivity";

// Vue d'ensemble en tête du panneau Réseau : le niveau actuel, puis une ligne par couche
// (Internet de l'application, serveur, salon local, pont). Chaque ligne dit son état en texte.
function Row({
  icon,
  title,
  value,
  on,
}: {
  icon: ReactNode;
  title: string;
  value: string;
  on: boolean;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-chat-row-hover text-foreground/70">{icon}</span>
      <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{title}</span>
      <span className="flex items-center gap-2 text-sm text-foreground/70">
        {/* Point plein = actif, point creux = inactif */}
        <span aria-hidden className={cn("size-2 rounded-full border", on ? "border-primary bg-primary" : "border-foreground/50")} />
        {value}
      </span>
    </li>
  );
}

export function LayersSummary() {
  const c = useConnectivity();

  const bridgeValue = !c.bridge.enabled
    ? "Désactivé"
    : c.bridge.phase === "paused"
      ? "En pause"
      : c.bridge.phase === "active"
        ? "Actif"
        : "En attente";

  const lanValue = !c.lanActive
    ? "Aucun salon"
    : c.lanRole === "host"
      ? c.lanPeers === null
        ? "Salon ouvert"
        : c.lanPeers === 0
          ? "Salon ouvert, personne encore"
          : `Salon ouvert, ${c.lanPeers} appareil${c.lanPeers > 1 ? "s" : ""}`
      : "Salon rejoint";

  return (
    <section aria-labelledby="net-summary" className="rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider">
      <h2 id="net-summary" className="text-lg font-semibold text-foreground">
        {c.label}
      </h2>
      <p className="mt-0.5 text-sm text-foreground/65">{c.hint}</p>
      <ul className="mt-2 divide-y divide-chat-divider">
        <Row icon={<Globe className="size-4" aria-hidden />} title="Internet de l'application" value={c.internetEnabled ? "Activé" : "Désactivé"} on={c.internetEnabled} />
        <Row icon={<Server className="size-4" aria-hidden />} title="Serveur" value={c.serverReachable ? "Joignable" : "Injoignable"} on={c.serverReachable} />
        <Row icon={<Radio className="size-4" aria-hidden />} title="Réseau local" value={lanValue} on={c.lanActive} />
        <Row icon={<Cable className="size-4" aria-hidden />} title="Pont" value={bridgeValue} on={c.bridge.enabled && c.bridge.phase === "active"} />
      </ul>
    </section>
  );
}
