//apps/chat/src/components/network/ConnectivityBar.tsx
import { Link } from "@tanstack/react-router";
import { ChevronRight, Radio, Wifi, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConnectivity, type ConnectivityLevel } from "./useConnectivity";

// Bande d'état sous l'en-tête : toujours visible, discrète quand tout va bien, plus marquée
// quand l'utilisateur doit savoir qu'il n'est pas relié au serveur. Elle mène au panneau Réseau.
// L'état est dit en toutes lettres et par une icône : jamais la couleur seule.
const VIEW: Record<ConnectivityLevel, { icon: typeof Wifi; tone: string }> = {
  online: { icon: Wifi, tone: "text-foreground/60" },
  lan: { icon: Radio, tone: "bg-chat-row-active text-foreground" },
  offline: { icon: WifiOff, tone: "bg-muted text-foreground" },
};

export function ConnectivityBar({ className }: { className?: string }) {
  const { level, label, hint } = useConnectivity();
  const { icon: Icon, tone } = VIEW[level];

  return (
    <Link
      to="/local"
      title={hint}
      role="status"
      aria-label={`${label}. ${hint} Ouvrir le panneau Réseau.`}
      className={cn(
        "group flex min-h-9 shrink-0 items-center gap-2 border-b border-chat-divider px-4 text-xs font-medium transition-colors",
        "hover:bg-chat-row-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="flex-1 truncate">{label}</span>
      {/* En ligne : rien à signaler, le détail reste à portée sans occuper de place */}
      {level !== "online" && <span className="truncate font-normal text-foreground/70 max-sm:hidden">{hint}</span>}
      <ChevronRight className="size-3.5 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
