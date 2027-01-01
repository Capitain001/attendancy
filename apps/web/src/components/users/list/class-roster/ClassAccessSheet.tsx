"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { SITE_URL } from "@/config/url";
import { useClassAccess } from "@/hooks/data/class-access/use-class-access";
import { buildClassJoinUrl, isClassAccessOpen } from "@/services/class-access";
import { ClassAccessQrCode } from "./ClassAccessQrCode";
import { LoadError, Message } from "./PanelStates";

async function copyClassJoinLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Lien copié");
  } catch {
    toast.error("Copie impossible");
  }
}

function ClassAccessContent({ classId }: { classId: string }) {
  const { data: access, isLoading, isError, refetch, setOpen, isSaving } =
    useClassAccess(classId);

  if (isLoading) return <Message>Chargement…</Message>;
  if (isError && access === undefined) {
    return <LoadError message="Impossible de charger l’accès." onRetry={() => void refetch()} />;
  }

  const isOpen = isClassAccessOpen(access?.openUntil ?? null, new Date());
  const joinUrl = access ? buildClassJoinUrl(SITE_URL, access.code) : null;

  return (
    <div className="flex flex-1 flex-col gap-4 pb-2">
      <div className="flex flex-col divide-y divide-border text-sm">
        {access && joinUrl && (
          <div className="flex flex-col items-center gap-6 pb-5 pt-8">
            <div className={isOpen ? "transition-opacity" : "opacity-35 grayscale transition-opacity"}>
              <ClassAccessQrCode url={joinUrl} size={180} />
            </div>

            <div className="flex w-full items-center justify-between gap-3">
              <p
                className={`font-mono text-xl font-semibold tracking-widest ${
                  isOpen ? "select-all" : "text-muted-foreground/50"
                }`}
              >
                {access.code}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xs"
                disabled={!isOpen}
                onClick={() => void copyClassJoinLink(joinUrl)}
              >
                Copier le lien
              </Button>
            </div>
          </div>
        )}

        <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
          <span>Activer</span>
          <Switch checked={isOpen} disabled={isSaving} onCheckedChange={(open) => setOpen.mutate(open)} />
        </label>
      </div>
    </div>
  );
}

export function ClassAccessSheet({
  classId,
  open,
  onOpenChange,
}: {
  classId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-4 overflow-y-auto px-6 py-4 sm:max-w-md">
        <SheetHeader className="gap-1 p-0 pr-8 text-left">
          <SheetTitle className="min-w-0 truncate text-xl font-semibold tracking-tight text-foreground">
            Accès à la classe
          </SheetTitle>
          <SheetDescription className="text-xs">
            Les élèves rejoignent par QR code, lien ou code.
          </SheetDescription>
        </SheetHeader>
        <ClassAccessContent classId={classId} />
      </SheetContent>
    </Sheet>
  );
}
