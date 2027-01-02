// src/components/session/closing/StudentPhotoViewer.tsx
"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

interface StudentPhotoViewerProps {
  name: string;
  avatarUrl: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** La photo seule, plein écran : un toucher la referme. */
export function StudentPhotoViewer({ name, avatarUrl, open, onOpenChange }: StudentPhotoViewerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        data-vaul-no-drag
        className="block h-dvh max-h-dvh w-screen max-w-none rounded-none border-0 bg-black p-0 sm:max-w-none"
      >
        <DialogTitle className="sr-only">Photo de {name}</DialogTitle>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Fermer la photo"
          className="flex size-full items-center justify-center"
        >
          <img src={avatarUrl} alt={name} className="max-h-full w-full object-contain" />
        </button>
      </DialogContent>
    </Dialog>
  );
}
