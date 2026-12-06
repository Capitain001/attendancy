import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { GraduationCap, Hash, Search, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";

export type ChannelSummary = {
  id: string;
  name: string | null;
  type?: string;
};

const CHANNEL_TYPE_FALLBACK: Record<string, string> = {
  ORG: "Général",
  CLASS: "Classe",
  GROUP: "Groupe",
  DM: "Message direct",
};

// Ordre et intitulé des sections de la liste ; un type inconnu tombe dans « Autres canaux ».
const SECTIONS = [
  { type: "ORG", title: "Général", icon: Hash },
  { type: "CLASS", title: "Classes", icon: GraduationCap },
  { type: "GROUP", title: "Groupes", icon: Users },
  { type: "DM", title: "Messages directs", icon: User },
] as const;

export function getChannelLabel(channel?: Pick<ChannelSummary, "name" | "type"> | null) {
  const name = channel?.name?.trim();
  if (name) return name;
  return (channel?.type && CHANNEL_TYPE_FALLBACK[channel.type]) ?? "Canal";
}

// Recherche insensible à la casse et aux accents : tout se fait sur la liste déjà en mémoire
// (le cache hors ligne suffit, aucune requête).
function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function ChannelList({
  channels,
  loading,
}: {
  channels: ChannelSummary[];
  loading: boolean;
}) {
  const [query, setQuery] = useState("");

  const sections = useMemo(() => {
    const needle = normalize(query.trim());
    const visible = needle
      ? channels.filter((c) => normalize(getChannelLabel(c)).includes(needle))
      : channels;

    const known = SECTIONS.map((section) => ({
      ...section,
      items: visible.filter((c) => c.type === section.type),
    }));
    const knownTypes = new Set<string>(SECTIONS.map((s) => s.type));
    const others = visible.filter((c) => !c.type || !knownTypes.has(c.type));
    return [...known, { type: "OTHER", title: "Autres canaux", icon: Hash, items: others }].filter(
      (section) => section.items.length > 0,
    );
  }, [channels, query]);

  // Squelette de lignes (avatar + deux lignes de texte) à la place d'un texte de chargement
  if (loading && channels.length === 0) {
    return (
      <div role="status" aria-label="Chargement des canaux" className="flex flex-col gap-1 p-3">
        <span className="sr-only">Chargement des canaux…</span>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} aria-hidden className="flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="size-11 shrink-0 animate-pulse rounded-full bg-chat-row-hover motion-reduce:animate-none" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-1/2 animate-pulse rounded bg-chat-row-hover motion-reduce:animate-none" />
              <div className="h-2.5 w-1/3 animate-pulse rounded bg-chat-row-hover motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (channels.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 p-8 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-chat-row-active text-foreground/70">
          <Hash className="size-6" aria-hidden />
        </span>
        <p className="text-sm text-foreground/70">
          Vous n&apos;avez accès à aucun canal pour l&apos;instant.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Recherche locale : filtre la liste affichée, sans réseau */}
      <div className="shrink-0 p-3 pb-1">
        <label className="relative block">
          <span className="sr-only">Rechercher une discussion</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground/50"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher"
            autoComplete="off"
            className="h-10 w-full rounded-full bg-chat-surface-raised pl-9 pr-4 text-sm text-foreground ring-1 ring-chat-divider placeholder:text-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      </div>

      <nav aria-label="Canaux" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {sections.length === 0 && (
          <p role="status" className="px-3 py-6 text-center text-sm text-foreground/60">
            Aucune discussion ne correspond à « {query.trim()} ».
          </p>
        )}

        {sections.map(({ type, title, icon: Icon, items }) => (
          <section key={type} aria-label={title} className="mb-2">
            <h2 className="px-3 pb-1 pt-3 text-[0.68rem] font-semibold uppercase tracking-wider text-foreground/50">
              {title}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {items.map((channel) => (
                <li key={channel.id}>
                  {/* Le Link pose aria-current="page" et data-status="active" sur le canal ouvert */}
                  <Link
                    to="/channels/$channelId"
                    params={{ channelId: channel.id }}
                    className={cn(
                      "flex min-h-chat-touch items-center gap-3 rounded-xl px-2 py-2 text-foreground/85 transition-colors hover:bg-chat-row-hover",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      "data-[status=active]:bg-chat-row-active data-[status=active]:text-foreground",
                    )}
                  >
                    {/* Pastille : initiale du canal, icône du type en surimpression */}
                    <span
                      aria-hidden
                      className="relative grid size-11 shrink-0 place-items-center rounded-full bg-chat-row-active text-base font-semibold"
                    >
                      {getChannelLabel(channel).charAt(0).toUpperCase()}
                      <span className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-chat-surface ring-1 ring-chat-divider">
                        <Icon className="size-3 text-foreground/70" />
                      </span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{getChannelLabel(channel)}</span>
                      <span className="truncate text-xs text-foreground/55">
                        {(channel.type && CHANNEL_TYPE_FALLBACK[channel.type]) ?? "Canal"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
