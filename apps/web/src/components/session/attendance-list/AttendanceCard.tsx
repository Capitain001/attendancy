// src/components/session/attendance-list/AttendanceCard.tsx
"use client";

import { motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { formatDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { GetScheduleAttendancesDto } from "@attendancy/types";
type AttendanceItem = GetScheduleAttendancesDto[number];

interface AttendanceCardProps {
  attendance: AttendanceItem;
  variant: "pending" | "confirmed";
  onConfirm?: () => void;
  isConfirming?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  disabled?: boolean;
}

function Initials({ name, className }: { name: string; className?: string }) {
  const parts = name.trim().split(" ");
  const letters = (
    parts.length >= 2
      ? parts[0][0] + parts[parts.length - 1][0]
      : name.slice(0, 2)
  ).toUpperCase();

  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold",
        className
      )}
      aria-hidden="true"
    >
      {letters}
    </div>
  );
}

export function AttendanceCard({
  attendance,
  variant,
  onConfirm,
  isConfirming = false,
  isSelected = false,
  onToggleSelect,
  disabled = false,
}: AttendanceCardProps) {
  const { user } = attendance.student;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const scanTime = formatDate(attendance.recordedAt, "TIME_SEC").slice(0, 5);
  const isConfirmed = variant === "confirmed";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: isConfirming ? 0.4 : 1, y: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
      className={cn(
        "flex items-center gap-3 px-3.5 py-2.5 transition-colors",
        !isConfirmed
          ? cn("hover:bg-muted/40", isSelected && "bg-muted/40")
          : "opacity-65"
      )}
    >
      <Initials
        name={fullName || "?"}
        className={cn(!isSelected && "text-foreground/60")}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-foreground">
          {fullName}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {scanTime}
        </span>
      </div>

      {!isConfirmed ? (
        <div className="flex shrink-0 items-center gap-2">
          {isConfirming && (
            <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
          )}
          <Switch
            checked={isSelected}
            onCheckedChange={() => onToggleSelect?.()}
            disabled={disabled || isConfirming}
            aria-label={`Sélectionner ${fullName}`}
          />
        </div>
      ) : (
        <span
          className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"
          aria-label="Présent"
        >
          <Check className="size-3.5" />
          Présent
        </span>
      )}
    </motion.div>
  );
}