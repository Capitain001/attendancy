//apps/chat/src/components/ui/ToggleSwitch.tsx
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Interrupteur natif : une case à cocher avec le rôle « switch », habillée en CSS pur (états
// portés par :checked via peer, aucun JavaScript de style). Clavier, lecteur d'écran et formulaires
// fonctionnent comme pour n'importe quelle case.
export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex min-h-chat-touch cursor-pointer items-center justify-between gap-4", className)}>
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {description && <span className="text-xs text-foreground/60">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="h-7 w-12 rounded-full bg-foreground/25 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
        />
        <span
          aria-hidden
          className="absolute left-0.5 top-0.5 size-6 rounded-full bg-background shadow transition-transform peer-checked:translate-x-5"
        />
      </span>
    </label>
  );
}
