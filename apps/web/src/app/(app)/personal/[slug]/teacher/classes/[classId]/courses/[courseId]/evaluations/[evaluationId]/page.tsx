import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { EvaluationGradingScreen } from "@/components/personal/teacher/evaluations/EvaluationGradingScreen";
import { courseEvaluationsPath } from "@/modules/personal/paths";
import { getEvaluationAction } from "@/services/evaluation";

export const metadata: Metadata = {
  title: "Saisie des notes | Attendancy",
  robots: { index: false, follow: false },
};

export default async function EvaluationGradingPage({
  params,
}: {
  params: Promise<{ slug: string; classId: string; courseId: string; evaluationId: string }>;
}) {
  await connection();
  const { slug, classId, courseId, evaluationId } = await params;

  const result = await getEvaluationAction(evaluationId);
  // L'évaluation doit appartenir au cours de l'URL
  if (result.data?.courseId !== courseId) notFound();

  return (
    <EvaluationGradingScreen
      evaluationId={evaluationId}
      backHref={courseEvaluationsPath(slug, classId, courseId)}
    />
  );
}
