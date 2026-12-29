// src/components/teacher/courses/ui/CreateEvaluationDialog.tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { createEvaluationAction } from '@/services/evaluation/actions'
import { EVALUATION_TYPES } from '@/services/evaluation/constants'
import type { EvaluationType } from '@/generated/prisma/client'

const TYPE_CONFIG: Record<EvaluationType, { label: string }> = {
  DEVOIR: { label: 'Devoir' },
  EXAMEN: { label: 'Examen' },
  PROJET: { label: 'Projet' },
  PARTICIPATION: { label: 'Participation' },
}

interface CreateEvaluationDialogProps {
  courseId: string
  courseName: string
}

export function CreateEvaluationDialog({
  courseId,
  courseName,
}: CreateEvaluationDialogProps) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  const [title, setTitle] = useState('')
  const [type, setType] = useState<EvaluationType>('DEVOIR')
  const [coefficient, setCoefficient] = useState('1')
  const [maxScore, setMaxScore] = useState('20')
  const [datedAt, setDatedAt] = useState(
    new Date().toISOString().split('T')[0] ?? '',
  )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      toast.error('Veuillez saisir un titre')
      return
    }

    startTransition(async () => {
      const res = await createEvaluationAction({
        courseId,
        title: title.trim(),
        type,
        coefficient: parseFloat(coefficient) || 1,
        maxScore: parseFloat(maxScore) || 20,
        datedAt: new Date(datedAt),
      })

      if ('error' in res) {
        toast.error(res.error)
        return
      }

      toast.success('Évaluation créée avec succès')
      setOpen(false)
      setTitle('')
      setCoefficient('1')
      setMaxScore('20')
      router.refresh()
    })
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-xs border border-foreground/20 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          <span>Nouvelle évaluation</span>
        </button>
      </SheetTrigger>

      <SheetContent side="right" className="flex w-full flex-col gap-6 px-6 py-2 sm:max-w-md">
        <div className="flex flex-col gap-12">
          <SheetHeader className="gap-2 p-0 text-left">
            <SheetTitle className="text-2xl font-semibold tracking-tight text-foreground">
              Nouvelle évaluation
            </SheetTitle>
            <SheetDescription className="text-sm text-muted-foreground">
              {courseName}
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-8">
            <div className="flex flex-col divide-y divide-border text-sm">
              {/* Intitulé */}
              <div className="flex flex-col gap-2 py-3">
                <label htmlFor="eval-title" className="text-muted-foreground">
                  Intitulé
                </label>
                <input
                  id="eval-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="ex. Devoir sur table N°1"
                  required
                  className="w-full bg-transparent text-base font-medium text-foreground placeholder:font-normal placeholder:text-foreground/30 focus:outline-none"
                />
              </div>

              {/* Type */}
              <div className="flex flex-col gap-2.5 py-3">
                <span className="text-muted-foreground">Type</span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {EVALUATION_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`rounded-xs border px-2 py-1.5 text-xs font-medium transition-colors ${
                        type === t
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-foreground/15 text-foreground/65 hover:border-foreground/30 hover:text-foreground'
                      }`}
                    >
                      {TYPE_CONFIG[t].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Coefficient */}
              <div className="flex items-center justify-between gap-4 py-3">
                <label htmlFor="eval-coeff" className="text-muted-foreground">
                  Coefficient
                </label>
                <input
                  id="eval-coeff"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={coefficient}
                  onChange={(e) => setCoefficient(e.target.value)}
                  className="w-20 bg-transparent text-right font-mono text-sm font-medium tabular-nums text-foreground focus:outline-none"
                />
              </div>

              {/* Barème */}
              <div className="flex items-center justify-between gap-4 py-3">
                <label htmlFor="eval-max" className="text-muted-foreground">
                  Barème (sur)
                </label>
                <input
                  id="eval-max"
                  type="number"
                  step="1"
                  min="1"
                  value={maxScore}
                  onChange={(e) => setMaxScore(e.target.value)}
                  className="w-20 bg-transparent text-right font-mono text-sm font-medium tabular-nums text-foreground focus:outline-none"
                />
              </div>

              {/* Date */}
              <div className="flex items-center justify-between gap-4 py-3">
                <label htmlFor="eval-date" className="text-muted-foreground">
                  Date
                </label>
                <input
                  id="eval-date"
                  type="date"
                  value={datedAt}
                  onChange={(e) => setDatedAt(e.target.value)}
                  required
                  className="bg-transparent text-right text-sm font-medium text-foreground focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-xs px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending || !title.trim()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xs bg-foreground px-4 text-xs font-medium text-background transition-opacity disabled:opacity-50"
              >
                {isPending && <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />}
                <span>Créer l&apos;évaluation</span>
              </button>
            </div>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  )
}