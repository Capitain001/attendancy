// src/services/class-request/validation.ts
import * as v from 'valibot'

export const classRequestListSchema = v.object({
  classId: v.pipe(v.string(), v.uuid('ID classe invalide')),
})

export type ClassRequestListInput = v.InferInput<typeof classRequestListSchema>
export type ClassRequestListOutput = v.InferOutput<typeof classRequestListSchema>
