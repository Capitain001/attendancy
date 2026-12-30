// src/components/notification/notification-history/list-header.tsx
"use client";

import { Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NotificationListHeader() {
  const pathname = usePathname();

  return (
    <div className="flex items-center justify-between px-2 pb-1">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Notifications
      </p>
      <Link
        href={`${pathname}/settings`}
        aria-label="Paramètres des notifications"
        className="flex size-8 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <Settings className="size-4" strokeWidth={1.75} />
      </Link>
    </div>
  );
}
