//apps/chat/src/components/shell/ScreenFrame.tsx
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Cadre d'un écran plein format (Salon LAN, Réseau) : barre fixe avec retour, contenu qui défile.
// Le cadre de l'application ne défile jamais : c'est ce conteneur qui porte le défilement.
export function ScreenFrame({
  title,
  backTo = "/channels",
  backLabel = "Discussions",
  actions,
  children,
  className,
  fill = false,
}: {
  title: string;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  // true : le contenu occupe toute la hauteur et gère son propre défilement (écran de conversation)
  fill?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-chat-surface">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-chat-divider px-2 md:px-4">
        <Link
          to={backTo}
          aria-label={`Retour : ${backLabel}`}
          className="inline-flex min-h-chat-touch items-center gap-1 rounded-lg px-2 text-sm text-foreground/70 transition-colors hover:bg-chat-row-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft className="size-5" aria-hidden />
          <span className="max-sm:sr-only">{backLabel}</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-foreground">{title}</h1>
        {actions}
      </header>
      <div
        className={cn(
          "min-h-0 flex-1",
          fill ? "flex flex-col" : "overflow-y-auto overscroll-contain",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
