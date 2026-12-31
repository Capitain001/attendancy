import type { ReactNode } from "react";

import type { GetClassRequestsDto } from "@/services/class-request";

export function ClassRequestRow({
  request,
  children,
}: {
  request: GetClassRequestsDto[number];
  children: ReactNode;
}) {
  const { firstName, lastName, email } = request.user;
  const name = [firstName, lastName].filter(Boolean).join(" ");

  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name || email}</p>
        {name && <p className="truncate text-xs text-muted-foreground">{email}</p>}
      </div>
      {children}
    </li>
  );
}
