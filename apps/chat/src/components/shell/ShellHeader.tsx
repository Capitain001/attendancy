//apps/chat/src/components/shell/ShellHeader.tsx
import { useAuthUser } from "@attendancy/auth";
import { ModeToggle, UserIcon } from "@attendancy/ui";
import { cn } from "@/lib/utils";

// En-tête du volet gauche : identité de l'utilisateur et thème. La déconnexion vit dans l'écran Compte (elle efface
// les données locales, mieux vaut l'expliquer avant). Les réglages
// d'appareil et de compte plus complets viendront avec l'écran Compte (étape 5).
export function ShellHeader({ className }: { className?: string }) {
  const user = useAuthUser();

  return (
    <header
      className={cn(
        "flex min-h-14 shrink-0 items-center gap-3 border-b border-chat-divider px-4",
        className,
      )}
    >
      <UserIcon
        name={user?.name}
        avatarUrl={user?.avatar_url}
        updatedAt={user?.updated_at}
        status={user?.status}
        className="size-9 shrink-0 border border-border/40 bg-muted"
      />

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold leading-tight text-foreground">
          Discussions
        </h1>
        {/* Nom de l'organisation : repère discret, sans jargon technique */}
        <p className="truncate text-xs leading-tight text-foreground/60">
          {user?.organization?.name ?? user?.name ?? "Attendancy Chat"}
        </p>
      </div>

      <ModeToggle />
    </header>
  );
}
