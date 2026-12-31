// src/services/admission/validation.ts
import * as v from 'valibot'
import { CLASS_ACCESS_ALPHABET, CLASS_ACCESS_LENGTH } from '@/services/class-access/constants'

const codePattern = new RegExp(`^[${CLASS_ACCESS_ALPHABET}]{${CLASS_ACCESS_LENGTH}}$`)

export const classCodeSchema = v.object({
  // Saisie manuelle : casse, espaces et tirets ignorés.
  code: v.pipe(
    v.string(),
    v.transform((value) => value.replace(/[\s-]/g, '').toUpperCase()),
    v.regex(codePattern, 'Code invalide'),
  ),
})

export type ClassCodeInput = v.InferInput<typeof classCodeSchema>
export type ClassCodeOutput = v.InferOutput<typeof classCodeSchema>

export const classJoinDecisionSchema = v.object({
  classRequestId: v.pipe(v.string(), v.uuid('ID demande invalide')),
  status: v.picklist(['ACCEPTED', 'REJECTED'], 'Décision invalide'),
})

export type ClassJoinDecisionInput = v.InferInput<typeof classJoinDecisionSchema>
export type ClassJoinDecisionOutput = v.InferOutput<typeof classJoinDecisionSchema>
