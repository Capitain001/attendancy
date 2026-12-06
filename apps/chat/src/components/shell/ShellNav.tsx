//apps/chat/src/components/shell/ShellNav.tsx
import { Link } from "@tanstack/react-router";
import { MessagesSquare, Radio, UserRound, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

// Quatre destinations, sans jargon. Le lien actif est porté par data-status (posé par le Link),
// et aria-current="page" : l'état ne dépend pas de la couleur seule.
const ITEMS = [
  { to: "/channels", label: "Discussions", icon: MessagesSquare },
  { to: "/lan", label: "Salon LAN", icon: Radio },
  { to: "/local", label: "Réseau", icon: Wifi },
  { to: "/account", label: "Compte", icon: UserRound },
] as const;

export function ShellNav({ className }: { className?: string }) {
  return (
    <nav
      aria-label="Navigation principale"
      className={cn("grid shrink-0 grid-cols-4 gap-1 border-t border-chat-divider p-1.5", className)}
    >
      {ITEMS.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          className={cn(
            "flex min-h-chat-touch flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[0.7rem] font-medium leading-tight text-foreground/65",
            "transition-colors hover:bg-chat-row-hover hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "data-[status=active]:bg-chat-row-active data-[status=active]:text-foreground",
          )}
        >
          <Icon className="size-5" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
