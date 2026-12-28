// src/components/teacher/students/StudentSectionHeader.tsx
import { ArrowLeft } from "lucide-react";

/** En-tête commun des sections de la fiche : retour à gauche, nom à droite. */
export function StudentSectionHeader({ title, onBack }: { title: string; onBack: () => void }) {
    return (
        // lg:pr-8 : laisse la place à la croix du panneau latéral
        <header className="flex items-center justify-between gap-4 lg:pr-8">
            <button
                type="button"
                onClick={onBack}
                aria-label="Retour"
                className="inline-flex min-h-9 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                <ArrowLeft aria-hidden="true" className="size-4" />
            </button>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        </header>
    );
}
