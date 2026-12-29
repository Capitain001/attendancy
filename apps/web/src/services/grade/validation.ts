// src/services/grade/validation.ts
import * as v from "valibot";
import type { InferInput, InferOutput } from "valibot";
import { validateWithId } from "@/utils/server/validation";

export const gradeEntrySchema = v.object({
  enrollmentId: v.pipe(v.string(), v.uuid("ID inscription invalide")),
  score: v.nullable(v.number()),
  isExcused: v.boolean(),
  comment: v.nullable(v.string()),
});

export type GradeEntryInput = InferInput<typeof gradeEntrySchema>;
export type GradeEntryOutput = InferOutput<typeof gradeEntrySchema>;

export const upsertGradesDataSchema = v.object({
  grades: v.array(gradeEntrySchema),
});

export const upsertGradesSchema = validateWithId("evaluationId", upsertGradesDataSchema);

export type UpsertGradesInput = InferInput<typeof upsertGradesSchema>;
export type UpsertGradesOutput = InferOutput<typeof upsertGradesSchema>;
