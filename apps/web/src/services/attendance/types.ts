// src/services/attendance/types.ts
import type { GetStudentTeacherAttendancesDto } from './generated.types'
export * from './generated.types'

/** Ligne brute renvoyée par `getStudentTeacherAttendances` / `getTeacherStudentAttendanceAction`. */
export type TeacherStudentAttendanceRowDto = GetStudentTeacherAttendancesDto[number]
