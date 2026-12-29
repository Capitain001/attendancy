"use client";

import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperSeparator,
} from "@/components/ui/stepper";

type Props = {
  title: string;
  /** Étudiants ayant une note ou une dispense sur cette évaluation. */
  gradedCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function DeleteEvaluationDialog({ open, onOpenChange, ...props }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {/* Démonté à la fermeture : le parcours reprend à la première étape */}
      <AlertDialogContent>
        <DeleteSteps {...props} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteSteps({ title, gradedCount, onConfirm }: Omit<Props, "open" | "onOpenChange">) {
  const [step, setStep] = useState(1);
  const question = `Supprimer « ${title} » ?`;

  const steps =
    gradedCount === 0
      ? [{ title: question, description: "Aucune note n’est liée à cette évaluation." }]
      : [
          {
            title: question,
            description: "La suppression affectera les notes existantes de cette évaluation.",
          },
          {
            title: "Ce qui sera supprimé",
            description: `${
              gradedCount > 1
                ? `${gradedCount} étudiants auront leur note ou dispense supprimée.`
                : "1 étudiant aura sa note ou dispense supprimée."
            } Les moyennes du cours seront recalculées.`,
          },
          { title: "Confirmer la suppression", description: "Cette action est définitive." },
        ];
  const current = steps[step - 1] ?? steps[0];
  const isLast = step >= steps.length;

  return (
    <>
      {steps.length > 1 && (
        <Stepper value={step} role="group" aria-label={`Étape ${step} sur ${steps.length}`}>
          <StepperNav>
            {steps.map((_, index) => (
              <StepperItem key={index} step={index + 1}>
                <StepperIndicator>{index + 1}</StepperIndicator>
                {index < steps.length - 1 && <StepperSeparator />}
              </StepperItem>
            ))}
          </StepperNav>
        </Stepper>
      )}

      <AlertDialogHeader>
        <AlertDialogTitle>{current.title}</AlertDialogTitle>
        <AlertDialogDescription aria-live="polite">{current.description}</AlertDialogDescription>
      </AlertDialogHeader>

      <AlertDialogFooter>
        <AlertDialogCancel>Annuler</AlertDialogCancel>
        {step > 1 && (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            Retour
          </Button>
        )}
        {/* `key` : un double clic sur « Continuer » ne doit pas atteindre « Supprimer » */}
        {isLast ? (
          <AlertDialogAction
            key="confirm"
            onClick={(event) => {
              if (event.detail > 1) return event.preventDefault();
              onConfirm();
            }}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            Supprimer
          </AlertDialogAction>
        ) : (
          <Button key="next" onClick={() => setStep(step + 1)}>
            Continuer
          </Button>
        )}
      </AlertDialogFooter>
    </>
  );
}
