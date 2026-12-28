// src/services/attendance/validation.ts

import * as v from 'valibot'
import { DEFAULT_TEACHER_OVERVIEW_PERIOD, TEACHER_OVERVIEW_PERIODS } from './constants'

// ─── Vue d'ensemble enseignant ───────────────────────────────────────────────

export const getTeacherAttendanceOverviewSchema = v.object({
  period: v.optional(v.picklist(TEACHER_OVERVIEW_PERIODS, 'Période invalide'), DEFAULT_TEACHER_OVERVIEW_PERIOD),
})

export type GetTeacherAttendanceOverviewInput = v.InferInput<typeof getTeacherAttendanceOverviewSchema>
export type GetTeacherAttendanceOverviewOutput = v.InferOutput<typeof getTeacherAttendanceOverviewSchema>

// ─── Présence d'un étudiant (fiche enseignant) ───────────────────────────────

export const getTeacherStudentAttendanceSchema = v.object({
  studentId: v.pipe(v.string(), v.uuid('Étudiant invalide')),
  classId: v.pipe(v.string(), v.uuid('Classe invalide')),
})

export type GetTeacherStudentAttendanceInput = v.InferInput<typeof getTeacherStudentAttendanceSchema>
export type GetTeacherStudentAttendanceOutput = v.InferOutput<typeof getTeacherStudentAttendanceSchema>
