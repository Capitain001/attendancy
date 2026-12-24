// src/components/session/closing/ClosingStudentDrawer.tsx
"use client";

import { useState, type ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { getStudentDisplay } from "./helpers/getStudentDisplay";
import { StudentPhotoViewer } from "./StudentPhotoViewer";
import type { ClosingStudent } from "./types";

interface ClosingStudentDrawerProps {
  student: ClosingStudent | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statusLabel: string;
  children: ReactNode;
}

/** Détail d'un étudiant : photo, nom, statut, puis le contenu propre au statut. */
export function ClosingStudentDrawer({ student, open, onOpenChange, statusLabel, children }: ClosingStudentDrawerProps) {
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  if (!student) return null;

  const { name, initials } = getStudentDisplay(student);
  const avatar = (
    <Avatar className="size-28">
      <AvatarImage src={student.avatarUrl ?? undefined} alt="" className="object-cover" />
      <AvatarFallback className="text-2xl text-muted-foreground">{initials}</AvatarFallback>
    </Avatar>
  );

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="p-[0.2px]">
        <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 overflow-y-auto px-4 pb-6 pt-4">
          {student.avatarUrl ? (
            <button type="button" onClick={() => setIsPhotoOpen(true)} aria-label="Voir la photo" className="rounded-full">
              {avatar}
            </button>
          ) : (
            avatar
          )}

          <DrawerHeader className="p-0 text-center">
            <DrawerTitle className="text-base">{name}</DrawerTitle>
            <DrawerDescription className="text-xs">{statusLabel}</DrawerDescription>
          </DrawerHeader>

          {children}
        </div>

        {student.avatarUrl && (
          <StudentPhotoViewer name={name} avatarUrl={student.avatarUrl} open={isPhotoOpen} onOpenChange={setIsPhotoOpen} />
        )}
      </DrawerContent>
    </Drawer>
  );
}
