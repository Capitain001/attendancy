"use client";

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
import { useClassAccess } from "@/hooks/data/class-access/use-class-access";
import { LoadError, Message } from "./PanelStates";

function ClassAccessSettingsContent({ classId }: { classId: string }) {
  const { data: access, isLoading, isError, refetch, setApproval, renewCode, isSaving } =
    useClassAccess(classId);

  if (isLoading) return <Message>Chargement…</Message>;
  if (isError && access === undefined) {
    return <LoadError message="Impossible de charger les paramètres." onRetry={() => void refetch()} />;
  }
  if (!access) {
    return <Message>Activez d’abord le QR code pour configurer les paramètres d’accès.</Message>;
  }

  return (
    <div className="flex flex-1 flex-col gap-4 pb-2">
      <div className="flex flex-col divide-y divide-border text-sm">
        <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
          <span>Valider les demandes</span>
          <Switch
            checked={access.requiresApproval}
            disabled={isSaving}
            onCheckedChange={(required) => setApproval.mutate(required)}
          />
        </label>
      </div>

      <div className="mt-auto border-t pt-3">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full rounded-xs text-muted-foreground hover:text-destructive"
              disabled={isSaving}
            >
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
              <AlertDialogAction onClick={() => renewCode.mutate()}>
                Changer le code
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

export function ClassAccessSettingsSheet({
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
            Paramètres
          </SheetTitle>
          <SheetDescription className="text-xs">
            Validation des demandes et renouvellement du code.
          </SheetDescription>
        </SheetHeader>
        <ClassAccessSettingsContent classId={classId} />
      </SheetContent>
    </Sheet>
  );
}
