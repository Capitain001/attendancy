// src/components/personal/teacher/section/PersonalCourseSettingsSheet.tsx
// Paramètres d'un cours (modification puis suppression) dans une seule sheet.
// UI React pure : aucune dépendance à Next ni aux server actions, les requêtes sont
// fournies par l'app hôte via `onSubmit` et `onRemove`.
'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'

import { Button } from '@/components/ui/button'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import {
    PersonalCourseEditForm,
    type CourseFormValues,
    type UpdateCourseResult,
} from '@/components/personal/teacher/section/PersonalCourseEditSheet'
import type { GetCourseDetailDto } from '@/services/course'

type Props = {
    course: Pick<NonNullable<GetCourseDetailDto>, 'name' | 'description' | 'credits' | 'durationTotal'>
    onSubmit: (values: CourseFormValues) => Promise<UpdateCourseResult>
    onSaved: () => void
    open: boolean
    onOpenChange: (open: boolean) => void
    // Fourni par l'app hôte : gère la suppression et la redirection éventuelle.
    onRemove: () => Promise<void>
}

export function PersonalCourseSettingsSheet({
    course,
    open,
    onOpenChange,
    onSubmit,
    onSaved,
    onRemove,
}: Props) {
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="flex w-full flex-col gap-6 overflow-y-auto px-6 py-2 sm:max-w-md">
                {/* Monté à l'ouverture seulement : la confirmation repart de zéro */}
                <SettingsContent
                    course={course}
                    onSubmit={onSubmit}
                    onSaved={onSaved}
                    onCancel={() => onOpenChange(false)}
                    onRemove={onRemove}
                />
            </SheetContent>
        </Sheet>
    )
}

type SettingsContentProps = Pick<Props, 'course' | 'onSubmit' | 'onSaved' | 'onRemove'> & {
    onCancel: () => void
}

function SettingsContent({ course, onSubmit, onSaved, onCancel, onRemove }: SettingsContentProps) {
    const [confirming, setConfirming] = useState(false)

    return (
        <div className="flex flex-col gap-8">
            <SheetHeader className="gap-4 p-0 text-left">
                <SheetTitle className="text-2xl font-semibold tracking-tight text-foreground">
                    Paramètres
                </SheetTitle>
                <SheetDescription className="sr-only">
                    Modification et suppression du cours
                </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col divide-y divide-border">
                <div className="pb-6">
                    <PersonalCourseEditForm
                        course={course}
                        onSubmit={onSubmit}
                        onSaved={onSaved}
                        onCancel={onCancel}
                    />
                </div>

                <section className="flex flex-col gap-4 py-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="grid gap-1">
                            <h2 className="text-sm font-medium text-foreground">Supprimer le cours</h2>
                            <p className="text-xs text-muted-foreground">
                                Retire le cours et ses séances de la classe.
                            </p>
                        </div>

                        {!confirming && (
                            <button
                                type="button"
                                onClick={() => setConfirming(true)}
                                className="shrink-0  cursor-pointer text-sm font-medium text-destructive transition-opacity hover:opacity-75"
                            >
                                Supprimer
                            </button>
                        )}
                    </div>

                    {confirming && (
                        <form action={onRemove}>
                            <ConfirmActions onCancel={() => setConfirming(false)} />
                        </form>
                    )}
                </section>
            </div>
        </div>
    )
}

// Annuler à gauche (secondaire), action destructive à droite.
function ConfirmActions({ onCancel }: { onCancel: () => void }) {
    const { pending } = useFormStatus()

    return (
        <div className="flex justify-end gap-4">
            <Button type="button" variant="ghost" onClick={onCancel} className='rounded-xs' disabled={pending}>
                Annuler
            </Button>
            <Button type="submit" variant="destructive" className='rounded-xs' disabled={pending}>
                {pending ? 'Suppression…' : 'Supprimer'}
            </Button>
        </div>
    )
}
