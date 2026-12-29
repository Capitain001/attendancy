"use client";

import { useState, type FormEvent } from "react";
import * as v from "valibot";
import { format } from "date-fns/format";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EVALUATION_TYPES, EVALUATION_TYPE_LABELS } from "@/services/evaluation/constants";
import type { CourseEvaluation } from "@/services/evaluation/utils";
import { createEvaluationSchema, type CreateEvaluationOutput } from "@/services/evaluation/validation";

type Props = {
  courseId: string;
  /** null = création */
  evaluation: CourseEvaluation | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSaving: boolean;
  onSubmit: (values: CreateEvaluationOutput) => void;
};

export function EvaluationFormSheet({ open, onOpenChange, ...props }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{props.evaluation ? "Modifier l’évaluation" : "Nouvelle évaluation"}</SheetTitle>
        </SheetHeader>
        {/* Monté à chaque ouverture : les champs repartent des valeurs de l'évaluation */}
        <EvaluationForm {...props} />
      </SheetContent>
    </Sheet>
  );
}

function EvaluationForm({
  courseId,
  evaluation,
  isSaving,
  onSubmit,
}: Omit<Props, "open" | "onOpenChange">) {
  const [error, setError] = useState<string>();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = v.safeParse(createEvaluationSchema, {
      courseId,
      title: data.get("title"),
      type: data.get("type"),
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
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-2xl space-y-4 px-4 pb-6">
      <label className="block space-y-1 text-sm">
        Titre
        <Input name="title" required maxLength={150} defaultValue={evaluation?.title} />
      </label>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="space-y-1">
          Type
          <select
            name="type"
            defaultValue={evaluation?.type ?? EVALUATION_TYPES[0]}
            className="h-9 w-full rounded-md border border-input bg-background px-2"
          >
            {EVALUATION_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVALUATION_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          Date
          <Input
            type="date"
            name="datedAt"
            required
            defaultValue={format(evaluation?.datedAt ?? new Date(), "yyyy-MM-dd")}
          />
        </label>
        <label className="space-y-1">
          Coefficient
          <Input type="number" name="coefficient" min={0.1} step="any" required defaultValue={evaluation?.coefficient ?? 1} />
        </label>
        <label className="space-y-1">
          Barème
          <Input type="number" name="maxScore" min={1} step="any" required defaultValue={evaluation?.maxScore ?? 20} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={isSaving}>
        {isSaving ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </form>
  );
}
