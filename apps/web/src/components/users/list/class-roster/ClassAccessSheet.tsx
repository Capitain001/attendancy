"use client";

import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
  const { data: access, isLoading, isError, refetch, setOpen, setApproval, renewCode, isSaving } =
    useClassAccess(classId);

  if (isLoading) return <Message>Chargement…</Message>;
  if (isError && access === undefined) {
    return <LoadError message="Impossible de charger l’accès." onRetry={() => void refetch()} />;
  }

  const isOpen = isClassAccessOpen(access?.openUntil ?? null, new Date());
  const joinUrl = access ? buildClassJoinUrl(SITE_URL, access.code) : null;

  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Accès ouvert
        <Switch checked={isOpen} disabled={isSaving} onCheckedChange={(open) => setOpen.mutate(open)} />
      </label>

      {isOpen && access && joinUrl && (
        <div className="flex flex-col items-center gap-3">
          <ClassAccessQrCode url={joinUrl} />
          <p className="font-mono text-2xl font-semibold tracking-widest select-all">{access.code}</p>
          <Button type="button" variant="outline" className="rounded-xs" onClick={() => void copyClassJoinLink(joinUrl)}>
            Copier le lien
          </Button>
        </div>
      )}

      {/* La validation et le code n'existent qu'après une première ouverture. */}
      {access && (
        <>
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            Valider chaque demande
            <Switch
              checked={access.requiresApproval}
              disabled={isSaving}
              onCheckedChange={(required) => setApproval.mutate(required)}
            />
          </label>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="ghost" className="rounded-xs" disabled={isSaving}>
                Changer le code
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Changer le code ?</AlertDialogTitle>
                <AlertDialogDescription>
                  L’ancien code, son QR code et son lien ne fonctionneront plus.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuler</AlertDialogCancel>
                <AlertDialogAction onClick={() => renewCode.mutate()}>Changer le code</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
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
      <SheetContent side="right" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Accès à la classe</SheetTitle>
          <SheetDescription>Les élèves rejoignent par QR code, lien ou code.</SheetDescription>
        </SheetHeader>
        <ClassAccessContent classId={classId} />
      </SheetContent>
    </Sheet>
  );
}
