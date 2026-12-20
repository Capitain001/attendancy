// src/components/personal/teacher/section/PersonalCourseEditSheet.tsx
// Édition de l'identité d'un cours (nom, crédits, durée, description) dans une sheet,
// même coque que TeacherScheduleDetailSheet. Champs en `input.underline` : épuré.
'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { input } from '@attendancy/ui/styles/ui/input'

import { Button } from '@/components/ui/button'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { GetCourseDetailDto } from '@/services/course'

type Course = NonNullable<GetCourseDetailDto>

export type UpdateCourseResult = { error?: string }

type Props = {
    course: Pick<Course, 'name' | 'description' | 'credits' | 'durationTotal'>
    open: boolean
    onOpenChange: (open: boolean) => void
    // Reçoit les champs `data.*` du formulaire ; l'id du cours est ajouté côté serveur.
    onSubmit: (formData: FormData) => Promise<UpdateCourseResult>
    onSaved: () => void
}

export function PersonalCourseEditSheet({ course, open, onOpenChange, onSubmit, onSaved }: Props) {
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="flex w-full flex-col gap-6 px-6 py-2 sm:max-w-md">
                {/* Monté à l'ouverture seulement : champs et message d'erreur repartent de zéro */}
                <EditForm
                    course={course}
                    onSubmit={onSubmit}
                    onSaved={onSaved}
                    onCancel={() => onOpenChange(false)}
                />
            </SheetContent>
        </Sheet>
    )
}

type EditFormProps = Pick<Props, 'course' | 'onSubmit' | 'onSaved'> & { onCancel: () => void }

function EditForm({ course, onSubmit, onSaved, onCancel }: EditFormProps) {
    const [error, setError] = useState<string | null>(null)
    const [isPending, startTransition] = useTransition()

    function handleSubmit(formData: FormData) {
        setError(null)
        startTransition(async () => {
            const res = await onSubmit(formData)
            if (res.error) setError(res.error)
            else onSaved()
        })
    }

    return (
        <form action={handleSubmit} className="flex flex-col gap-12">
            <SheetHeader className="gap-4 p-0 text-left">
                <SheetTitle className="text-2xl font-semibold tracking-tight text-foreground">
                    Modifier le cours
                </SheetTitle>
                <SheetDescription className="sr-only">
                    Nom, crédits, durée prévue et description du cours
                </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-6">
                <Field label="Nom">
                    <input
                        name="data.name"
                        defaultValue={course.name}
                        required
                        maxLength={100}
                        className={input.underline}
                    />
                </Field>

                <Field label="Crédits">
                    <input
                        name="data.credits"
                        type="number"
                        inputMode="decimal"
                        defaultValue={course.credits}
                        required
                        min={0}
                        step={0.5}
                        className={input.underline}
                    />
                </Field>

                <Field label="Durée prévue" suffix="h">
                    <input
                        name="data.durationTotal"
                        type="number"
                        inputMode="numeric"
                        defaultValue={course.durationTotal}
                        required
                        min={0}
                        step={1}
                        className={input.underline}
                    />
                </Field>

                <Field label="Description">
                    <textarea
                        name="data.description"
                        rows={4}
                        defaultValue={course.description ?? ''}
                        maxLength={500}
                        className={cn(input.underline, input.textarea, 'resize-none')}
                    />
                </Field>
            </div>

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            {/* Annuler à gauche (rien n'est enregistré), enregistrer à droite */}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={onCancel} disabled={isPending}>
                    Annuler
                </Button>
                <Button type="submit" disabled={isPending}>
                    {isPending ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
            </div>
        </form>
    )
}

// Libellé discret au-dessus du champ ; le <label> englobant donne le focus au clic.
function Field({ label, suffix, children }: { label: string; suffix?: string; children: ReactNode }) {
    return (
        <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="flex items-center gap-2">
                {children}
                {suffix && <span className="text-muted-foreground">{suffix}</span>}
            </span>
        </label>
    )
}