// src/services/session/validation.ts
// src/services/session/validation.ts (ajout)
import * as v from 'valibot'

export const getTeacherPastSessionsSchema = v.object({
  teacherId: v.pipe(v.string(), v.uuid('ID invalide')),
  page: v.pipe(v.number(), v.integer(), v.minValue(1, 'Page invalide')),
})

export type GetTeacherPastSessionsInput = v.InferInput<typeof getTeacherPastSessionsSchema>
export type GetTeacherPastSessionsOutput = v.InferOutput<typeof getTeacherPastSessionsSchema>

export const completeSessionSchema = v.object({
  scheduleId: v.pipe(v.string(), v.uuid('ID invalide')),
  excludedIds: v.array(v.pipe(v.string(), v.uuid('ID invalide'))),
  presentStudentIds: v.array(v.pipe(v.string(), v.uuid('ID invalide'))),
  notes: v.array(
    v.object({
      studentId: v.pipe(v.string(), v.uuid('ID invalide')),
      note: v.pipe(v.string(), v.trim(), v.maxLength(500, 'Note trop longue (500 caractères max)')),
    }),
  ),
})

export type CompleteSessionInput = v.InferInput<typeof completeSessionSchema>
export type CompleteSessionOutput = v.InferOutput<typeof completeSessionSchema>
