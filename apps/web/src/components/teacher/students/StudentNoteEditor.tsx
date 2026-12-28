// src/components/teacher/students/StudentNoteEditor.tsx
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { NOTE_MAX_LENGTH } from "@/services/note/constants";
import { formatNoteDate } from "./note-date";
import type { StudentNote } from "./StudentNotesSection";
import { StudentSectionHeader } from "./StudentSectionHeader";

/** Saisie pleine hauteur d'une note. Monté une fois par note ouverte. */
export function StudentNoteEditor({
    note,
    isSaving,
    isRemoving,
    error,
    onSave,
    onRemove,
    onClose,
}: {
    note: StudentNote | null;
    isSaving: boolean;
    isRemoving: boolean;
    error: string | null;
    onSave: (content: string) => void;
    onRemove: (noteId: string) => void;
    onClose: () => void;
}) {
    const [content, setContent] = useState(note?.content ?? "");
    // Confirmation affichée à la place des actions, sans boîte de dialogue
    const [confirm, setConfirm] = useState<"discard" | "remove" | null>(null);

    const isBusy = isSaving || isRemoving;
    const isDirty = content.trim() !== (note?.content ?? "");

    return (
        <section className="flex h-full min-h-full flex-col gap-4 px-4 pt-2 pb-6">
            <StudentSectionHeader
                title={note ? formatNoteDate(note.createdAt) : "Nouvelle note"}
                onBack={() => (isDirty ? setConfirm("discard") : onClose())}
            />

            {/* data-vaul-no-drag : faire défiler le texte ne doit pas fermer le drawer */}
            <textarea
                autoFocus
                data-vaul-no-drag
                aria-label="Note"
                placeholder="Écrire une note…"
                maxLength={NOTE_MAX_LENGTH}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={isBusy}
                className="w-full flex-1 resize-none border-0 bg-transparent p-0 text-base leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60"
            />

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            {confirm ? (
                <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-foreground/75">
                        {confirm === "remove" ? "Supprimer cette note ?" : "Abandonner les changements ?"}
                    </p>
                    <div className="flex shrink-0 gap-2">
                        <Button type="button" variant="ghost" onClick={() => setConfirm(null)}>
                            Annuler
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={isBusy}
                            onClick={() => (confirm === "remove" && note ? onRemove(note.id) : onClose())}
                        >
                            {confirm === "remove" ? "Supprimer" : "Abandonner"}
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="flex items-center justify-between gap-2">
                    {note ? (
                        <Button type="button" variant="ghost" disabled={isBusy} onClick={() => setConfirm("remove")}>
                            Supprimer
                        </Button>
                    ) : (
                        <span />
                    )}
                    <Button
                        type="button"
                        className="h-11 rounded-xl px-6"
                        disabled={isBusy || !content.trim() || !isDirty}
                        onClick={() => onSave(content)}
                    >
                        {isSaving ? "Enregistrement…" : "Enregistrer"}
                    </Button>
                </div>
            )}
        </section>
    );
}
