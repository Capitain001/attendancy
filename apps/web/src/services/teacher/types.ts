// src/services/teacher/types.ts

import { GetTeacherDto, GetTeachersDto } from './generated.types'


export type GetTeacherItem = GetTeachersDto[number]

export type GetTeacherNotNull       = NonNullable<GetTeacherDto>
export * from './generated.types'



