// src/features/personal/services/course/validation.ts
import * as v from 'valibot'
import { validateWithId } from '@/utils/server/validation'
import type { UpdatePersonalCourseData } from './types'

export const createPersonalCourseSchema = v.object({
  classId: v.pipe(v.string(), v.uuid('ID invalide')),
  name: v.pipe(v.string(), v.trim(), v.minLength(1, 'Nom requis'), v.maxLength(100)),
  // Décision de l'appelant : créer aussi un groupe lié au cours (ex. classe THEMATIC).
  withGroup: v.optional(v.boolean()),
})

export type CreatePersonalCourseInput = v.InferInput<typeof createPersonalCourseSchema>
export type CreatePersonalCourseOutput = v.InferOutput<typeof createPersonalCourseSchema>

export const getPersonalCoursesSchema = v.object({
  classId: v.optional(v.pipe(v.string(), v.uuid("ID de classe invalide"))),
});

export type GetPersonalCoursesInput = v.InferInput<typeof getPersonalCoursesSchema>;
export type GetPersonalCoursesOutput = v.InferOutput<typeof getPersonalCoursesSchema>;


// ─── Update : modifier l'identité du cours ───────────────────────────────────
// Deux schémas : le payload seul, puis la forme englobante { courseId, data }
// validée en un seul safeParse (norme V2 : l'id est vérifié comme les données).
export const updatePersonalCourseDataSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1, 'Nom requis'), v.maxLength(100))),
  // "" (champ vidé dans le formulaire) → null : sinon on stockerait une chaîne vide
  // au lieu d'effacer la description.
  description: v.optional(
    v.pipe(v.string(), v.trim(), v.maxLength(500), v.transform((value) => value || null)),
  ),
  // Nombres stricts : la conversion chaîne → nombre se fait dans la couche formulaire (form.ts),
  // pour ne pas casser un appelant qui passe déjà de vrais nombres.
  credits: v.optional(v.number('Crédits invalides')),
  // Int en base : un décimal serait refusé par Prisma, d'où v.integer.
  durationTotal: v.optional(
    v.pipe(v.number('Durée invalide'), v.integer('Durée : nombre entier requis')),
  ),
} satisfies Record<keyof UpdatePersonalCourseData, unknown>)

export type UpdatePersonalCourseDataInput = v.InferInput<typeof updatePersonalCourseDataSchema>
export type UpdatePersonalCourseDataOutput = v.InferOutput<typeof updatePersonalCourseDataSchema>

export const updatePersonalCourseSchema = validateWithId('courseId', updatePersonalCourseDataSchema)

export type UpdatePersonalCourseInput = v.InferInput<typeof updatePersonalCourseSchema> // { courseId: string; data: UpdatePersonalCourseDataInput }
export type UpdatePersonalCourseOutput = v.InferOutput<typeof updatePersonalCourseSchema> // { courseId: string; data: UpdatePersonalCourseDataOutput }