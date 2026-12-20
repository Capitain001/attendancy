// src/features/personal/services/course/types.ts
export * from './generated.types'

import type { Prisma } from '@/generated/prisma/client'
import { GetPersonalCoursesDto } from './generated.types'

// classId + name viennent du modèle Course ; teacherId (CourseTeacher) et
// withGroup (décision de l'appelant) sont des paramètres de flux, pas des champs Course.
export type CreatePersonalCourseData = Pick<Prisma.CourseUncheckedCreateInput, 'classId' | 'name'> & {
  teacherId: string
  withGroup?: boolean
}


export type PersonalCourseItem = GetPersonalCoursesDto[number];

// Unité : Course.durationTotal est exprimée en heures (affichée « Xh » dans l'UI).
// Documentée ici une seule fois : aucun nom de variable ou de prop ne porte l'unité.

// Champs d'identité modifiables par le prof : tous des champs directs de Course.
// Partial = update partiel ; c'est la validation qui décide de ce qui est obligatoire.
export type UpdatePersonalCourseData = Partial<
  Pick<Prisma.CourseUncheckedCreateInput, 'name' | 'description' | 'credits' | 'durationTotal'>
>