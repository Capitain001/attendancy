// src/components/session/attendance-list/AttendanceTableRow.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { isPresentStatus, type AttendanceRow } from "./helpers/buildAttendanceRows";

const CHECKED_STYLE =
  "data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background";

interface AttendanceTableRowProps {
  row: AttendanceRow;
  position: number;
  isExcluded: boolean;
  onToggle: () => void;
}

export function AttendanceTableRow({ row, position, isExcluded, onToggle }: AttendanceTableRowProps) {
  const isPending = row.status === "PENDING";
  const isPresent = isPresentStatus(row.status);
  const canToggle = isPending;
  // Un scan en attente est coché tant que le prof ne l’a pas retiré.
  const isChecked = isPresent || (isPending && !isExcluded);

  return (
    <tr
      onClick={canToggle ? onToggle : undefined}
      className={cn(
        "select-none transition-colors",
        !isPending && "text-muted-foreground",
        canToggle && "cursor-pointer active:bg-muted/60",
      )}
    >
      <td className="border-b border-r border-border px-1 py-1.5 text-center font-mono text-[11px] tabular-nums text-muted-foreground sm:py-2">
        {position}
      </td>
      <td className="min-w-0 border-b border-r border-border px-3 py-1.5 text-sm sm:py-2">
        <span className={cn("block truncate", isPending && "font-medium text-foreground")} title={row.name}>
          {row.name}
        </span>
      </td>
      {/* stopPropagation évite le double toggle ligne + case */}
      <td className="border-b border-border p-0 text-center" onClick={(event) => event.stopPropagation()}>
        <label className={cn("flex h-9 w-full items-center justify-center sm:h-10", canToggle && "cursor-pointer")}>
          <Checkbox
            checked={isChecked}
            disabled={!canToggle}
            onCheckedChange={onToggle}
            aria-label={`${row.name} présent`}
            className={cn(
              "rounded-xs transition-all",
              CHECKED_STYLE,
              isPresent && "disabled:opacity-35",
            )}
          />
        </label>
      </td>
    </tr>
  );
}
