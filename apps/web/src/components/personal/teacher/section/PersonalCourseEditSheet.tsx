// src/components/personal/teacher/section/PersonalCourseEditSheet.tsx
// Édition de l'identité d'un cours (nom, crédits, durée, description) dans une sheet,
// même coque que TeacherScheduleDetailSheet. Champs en `input.underline` : épuré.
// UI React pure : aucune dépendance à Next ni aux server actions, la requête est fournie
// par l'app hôte via `onSubmit`.
'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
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
import { rippleButtonClasses } from '@/components/ui/ripple-button'

type Course = NonNullable<GetCourseDetailDto>

export type CourseFormValues = {
    name: string
    credits: number
    durationTotal: number
    description: string
}

export type UpdateCourseResult = { error?: string }

type Props = {
    course: Pick<Course, 'name' | 'description' | 'credits' | 'durationTotal'>
    open: boolean
    onOpenChange: (open: boolean) => void
    // Fourni par l'app hôte : l'id du cours et l'org sont gérés de son côté.
    onSubmit: (values: CourseFormValues) => Promise<UpdateCourseResult>
    onSaved: () => void
}

// Chaîne vide → NaN : le schéma la refuse, là où Number("") donnerait 0 en silence.
function toNumber(value: FormDataEntryValue | null) {
    const text = String(value ?? '').trim()
    return text === '' ? NaN : Number(text)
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
    const [isPending, setIsPending] = useState(false)

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        // preventDefault : pas de reset automatique des champs, la saisie survit à une erreur
        e.preventDefault()
        const fd = new FormData(e.currentTarget)

        setError(null)
        setIsPending(true)
        try {
            const res = await onSubmit({
                name: String(fd.get('name') ?? ''),
                credits: toNumber(fd.get('credits')),
                durationTotal: toNumber(fd.get('durationTotal')),
                description: String(fd.get('description') ?? ''),
            })
            if (res.error) setError(res.error)
            else onSaved()
        } catch {
            setError('Une erreur est survenue.')
        } finally {
            setIsPending(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-12">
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
                        name="name"
                        defaultValue={course.name}
                        required
                        maxLength={100}
                        className={input.underline}
                    />
                </Field>

                <Field label="Crédits">
                    <input
                        name="credits"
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
                        name="durationTotal"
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
                        name="description"
                        rows={4}
                        defaultValue={course.description ?? ''}
                        maxLength={500}
                        placeholder="Objectifs, programme, notes…"
                        className={cn(
                            input.textarea,
                            'rounded-xs border border-border/10  focus-visible:border-text-primary'
                        )}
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

                <button
                    type="submit" disabled={isPending}
                    className={cn(
                        rippleButtonClasses,
                        " rounded-xs py-2",
                    )}

                >
                    {isPending ? 'Enregistrement…' : 'Enregistrer'}
                </button>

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