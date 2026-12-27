// src/components/personal/teacher/section/PersonalCourseEditSheet.tsx
// Formulaire d'identité d'un cours (nom, crédits, durée, description), affiché dans
// PersonalCourseSettingsSheet. UI React pure : la requête est fournie par `onSubmit`.
'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { input } from '@attendancy/ui/styles/ui/input'

import { Button } from '@/components/ui/button'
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

// Chaîne vide → NaN : le schéma la refuse, là où Number("") donnerait 0 en silence.
function toNumber(value: FormDataEntryValue | null) {
    const text = String(value ?? '').trim()
    return text === '' ? NaN : Number(text)
}

type EditFormProps = {
    course: Pick<Course, 'name' | 'description' | 'credits' | 'durationTotal'>
    // Fourni par l'app hôte : l'id du cours et l'org sont gérés de son côté.
    onSubmit: (values: CourseFormValues) => Promise<UpdateCourseResult>
    onSaved: () => void
    onCancel: () => void
}

export function PersonalCourseEditForm({ course, onSubmit, onSaved, onCancel }: EditFormProps) {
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
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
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