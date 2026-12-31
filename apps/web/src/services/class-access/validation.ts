// src/services/class-access/validation.ts
import * as v from 'valibot'

const classId = v.pipe(v.string(), v.uuid('ID classe invalide'))

export const classAccessTargetSchema = v.object({ classId })

export type ClassAccessTargetInput = v.InferInput<typeof classAccessTargetSchema>
export type ClassAccessTargetOutput = v.InferOutput<typeof classAccessTargetSchema>

export const classAccessApprovalSchema = v.object({
  classId,
  requiresApproval: v.boolean('Valeur invalide'),
})

export type ClassAccessApprovalInput = v.InferInput<typeof classAccessApprovalSchema>
export type ClassAccessApprovalOutput = v.InferOutput<typeof classAccessApprovalSchema>
