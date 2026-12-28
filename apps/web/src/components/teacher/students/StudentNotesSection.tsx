// src/components/teacher/students/StudentNotesSection.tsx
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { GetResourceNotesDto } from "@/services/note/types";
import { formatNoteDate, isEdited } from "./note-date";
import { StudentSectionHeader } from "./StudentSectionHeader";

export type StudentNote = Pick<GetResourceNotesDto[number], "id" | "content" | "createdAt" | "updatedAt">;

/** Liste seule : la saisie se fait dans StudentNoteEditor. */
export function StudentNotesSection({
    notes,
    isPending,
    error,
    onRetry,
    onBack,
    onOpenNote,
}: {
    notes: StudentNote[];
    isPending: boolean;
    error: string | null;
    onRetry: () => void;
    onBack: () => void;
    /** `null` = nouvelle note. */
    onOpenNote: (note: StudentNote | null) => void;
}) {
    return (
        <section className="flex min-h-full flex-col gap-4 px-4 pt-2 pb-6">
            <StudentSectionHeader title="Suivi" onBack={onBack} />

            {isPending ? (
                <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-3">
                    <Skeleton className="h-14 rounded-xs" />
                    <Skeleton className="h-14 rounded-xs" />
                </div>
            ) : error ? (
                <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-destructive">{error}</p>
                    <Button type="button" variant="outline" className="rounded-xs" onClick={onRetry}>
                        Réessayer
                    </Button>
                </div>
            ) : (
                <>
                    {notes.length === 0 ? (
                        <p className="py-8 text-center text-sm text-foreground/50">
                            Aucune note. Toi seul peux lire ce que tu écris ici.
                        </p>
                    ) : (
                        <ul className="divide-y divide-foreground/10">
                            {notes.map((note) => (
                                <li key={note.id}>
                                    <button
                                        type="button"
                                        onClick={() => onOpenNote(note)}
                                        className="flex w-full flex-col gap-1 py-4 text-left transition-opacity hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    >
                                        <span className="text-xs text-foreground/50">
                                            {formatNoteDate(note.createdAt)}
                                            {isEdited(note) && `, modifiée le ${formatNoteDate(note.updatedAt)}`}
                                        </span>
                                        <span className="line-clamp-3 whitespace-pre-line text-sm text-foreground/90">
                                            {note.content}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <Button type="button" className="mt-auto h-11 rounded-xl" onClick={() => onOpenNote(null)}>
                        Nouvelle note
                    </Button>
                </>
            )}
        </section>
    );
}
