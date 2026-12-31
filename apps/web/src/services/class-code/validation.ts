// src/services/class-code/validation.ts
import * as v from 'valibot'

const classId = v.pipe(v.string(), v.uuid('ID classe invalide'))

export const classCodeTargetSchema = v.object({ classId })

export type ClassCodeTargetInput = v.InferInput<typeof classCodeTargetSchema>
export type ClassCodeTargetOutput = v.InferOutput<typeof classCodeTargetSchema>

export const classCodeApprovalSchema = v.object({
  classId,
  requiresApproval: v.boolean('Valeur invalide'),
})

export type ClassCodeApprovalInput = v.InferInput<typeof classCodeApprovalSchema>
export type ClassCodeApprovalOutput = v.InferOutput<typeof classCodeApprovalSchema>
