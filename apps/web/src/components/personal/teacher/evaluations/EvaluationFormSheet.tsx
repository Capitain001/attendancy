"use client";

import { useState, type FormEvent } from "react";
import * as v from "valibot";
import { format } from "date-fns/format";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EVALUATION_TYPES, EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import type { CourseEvaluation } from "@/services/evaluation/utils";
import { createEvaluationSchema, type CreateEvaluationOutput } from "@/services/evaluation/validation";

type Props = {
  courseId: string;
  /** null = création */
  evaluation: Pick<CourseEvaluation, "title" | "type" | "datedAt" | "coefficient" | "maxScore"> | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSaving: boolean;
  onSubmit: (values: CreateEvaluationOutput) => void;
};

export function EvaluationFormSheet({ open, onOpenChange, ...props }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-6 overflow-y-auto px-6 py-2 sm:max-w-md">
        <div className="flex flex-col gap-12">
          <SheetHeader className="gap-2 p-0 text-left">
            <SheetTitle className="text-2xl font-semibold tracking-tight text-foreground">
              {props.evaluation ? "Modifier l’évaluation" : "Nouvelle évaluation"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Formulaire d’évaluation
            </SheetDescription>
          </SheetHeader>

          {/* Monté à chaque ouverture : les champs repartent des valeurs de l'évaluation */}
          <EvaluationForm {...props} onCancel={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function EvaluationForm({
  courseId,
  evaluation,
  isSaving,
  onSubmit,
  onCancel,
}: Omit<Props, "open" | "onOpenChange"> & { onCancel: () => void }) {
  const [error, setError] = useState<string>();
  const [selectedType, setSelectedType] = useState(evaluation?.type ?? EVALUATION_TYPES[0]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = v.safeParse(createEvaluationSchema, {
      courseId,
      title: data.get("title"),
      type: selectedType,
      // Midi local : le jour ne change pas avec le fuseau
      datedAt: new Date(`${data.get("datedAt")}T12:00`),
      coefficient: Number(data.get("coefficient")),
      maxScore: Number(data.get("maxScore")),
    });
    if (!parsed.success) return setError(parsed.issues[0].message);
    setError(undefined);
    onSubmit(parsed.output);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      <div className="flex flex-col divide-y divide-border text-sm">
        {/* Intitulé */}
        <div className="flex flex-col gap-2 py-3">
          <label htmlFor="eval-title" className="text-muted-foreground">
            Titre
          </label>
          <input
            id="eval-title"
            name="title"
            required
            maxLength={150}
            defaultValue={evaluation?.title}
            placeholder="ex. Devoir sur table N°1"
            className="w-full bg-transparent text-base font-medium text-foreground placeholder:font-normal placeholder:text-foreground/30 focus:outline-none"
          />
        </div>

        {/* Type */}
        <div className="flex flex-col gap-2.5 py-3">
          <span className="text-muted-foreground">Type</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {EVALUATION_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`rounded-xs border px-2 py-1.5 text-xs font-medium transition-colors ${
                  selectedType === type
                    ? "border-foreground bg-foreground text-background"
                    : "border-foreground/15 text-foreground/65 hover:border-foreground/30 hover:text-foreground"
                }`}
              >
                {EVALUATION_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>

        {/* Date */}
        <div className="flex items-center justify-between gap-4 py-3">
          <label htmlFor="eval-date" className="text-muted-foreground">
            Date
          </label>
          <input
            id="eval-date"
            type="date"
            name="datedAt"
            required
            defaultValue={format(evaluation?.datedAt ?? new Date(), "yyyy-MM-dd")}
            className="bg-transparent text-right text-sm font-medium text-foreground focus:outline-none"
          />
        </div>

        {/* Coefficient */}
        <div className="flex items-center justify-between gap-4 py-3">
          <label htmlFor="eval-coeff" className="text-muted-foreground">
            Coefficient
          </label>
          <input
            id="eval-coeff"
            type="number"
            name="coefficient"
            min={0.1}
            step="any"
            required
            defaultValue={evaluation?.coefficient ?? 1}
            className="w-20 bg-transparent text-right font-mono text-sm font-medium tabular-nums text-foreground focus:outline-none"
          />
        </div>

        {/* Barème */}
        <div className="flex items-center justify-between gap-4 py-3">
          <label htmlFor="eval-max" className="text-muted-foreground">
            Barème
          </label>
          <input
            id="eval-max"
            type="number"
            name="maxScore"
            min={1}
            step="any"
            required
            defaultValue={evaluation?.maxScore ?? 20}
            className="w-20 bg-transparent text-right font-mono text-sm font-medium tabular-nums text-foreground focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xs px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex h-9 items-center justify-center rounded-xs bg-foreground px-4 text-xs font-medium text-background transition-opacity disabled:opacity-50"
        >
          {isSaving ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}