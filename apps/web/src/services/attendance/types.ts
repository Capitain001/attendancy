// src/services/attendance/types.ts
import type { GetTeacherStudentAttendanceDto } from './generated.types'
export * from './generated.types'

/** Ligne brute renvoyée par `getTeacherStudentAttendance` / `getTeacherStudentAttendanceAction`. */
export type TeacherStudentAttendanceRowDto = GetTeacherStudentAttendanceDto[number]
