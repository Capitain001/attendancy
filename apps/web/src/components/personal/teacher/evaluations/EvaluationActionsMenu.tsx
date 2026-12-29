"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCourseEvaluations } from "@/hooks/data/evaluation/use-course-evaluations";
import { isHandled } from "@/services/evaluation/policy";
import type { GetEvaluationDetailDto } from "@/services/evaluation/types";
import type { CreateEvaluationOutput } from "@/services/evaluation/validation";
import { DeleteEvaluationDialog } from "./DeleteEvaluationDialog";
import { EvaluationFormSheet } from "./EvaluationFormSheet";

type Props = { evaluation: NonNullable<GetEvaluationDetailDto>; onDeleted: () => void };

/** Modifier et supprimer, depuis le détail d'une évaluation. */
export function EvaluationActionsMenu({ evaluation, onDeleted }: Props) {
  const { save, isSaving, remove } = useCourseEvaluations(evaluation.courseId);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const gradedCount = evaluation.grades.filter(isHandled).length;

  const handleSubmit = async ({ courseId: _courseId, ...data }: CreateEvaluationOutput) => {
    try {
      await save({ evaluationId: evaluation.id, data });
      setIsFormOpen(false);
    } catch {
      // Toast déjà affiché par le hook : la sheet reste ouverte
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Actions de l’évaluation"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-xs text-foreground/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <MoreHorizontal aria-hidden="true" className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setIsFormOpen(true)}>Modifier</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onSelect={() => setIsConfirmOpen(true)}>
            Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <EvaluationFormSheet
        courseId={evaluation.courseId}
        evaluation={evaluation}
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        isSaving={isSaving}
        onSubmit={handleSubmit}
      />

      <DeleteEvaluationDialog
        title={evaluation.title}
        gradedCount={gradedCount}
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        onConfirm={() =>
          remove(
            { evaluationId: evaluation.id, confirmedGradeCount: gradedCount },
            { onSuccess: onDeleted },
          )
        }
      />
    </>
  );
}
