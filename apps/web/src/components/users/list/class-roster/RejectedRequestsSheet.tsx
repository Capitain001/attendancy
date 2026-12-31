import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { GetClassRequestsDto } from "@/services/class-request";
import { ClassRequestRow } from "./ClassRequestRow";

export function RejectedRequestsSheet({
  open,
  onOpenChange,
  requests,
  disabled,
  onAccept,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  requests: GetClassRequestsDto;
  disabled: boolean;
  onAccept: (classRequestId: string) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Demandes refusées</SheetTitle>
        </SheetHeader>
        <ul className="divide-y divide-border/40 px-4">
          {requests.map((request) => (
            <ClassRequestRow key={request.id} request={request}>
              <Button type="button" size="sm" className="rounded-xs" disabled={disabled} onClick={() => onAccept(request.id)}>
                Accepter
              </Button>
            </ClassRequestRow>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
