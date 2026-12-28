// ⚠ Fichier généré automatiquement — NE PAS ÉDITER À LA MAIN
// Régénérer : npx tsx scripts/generate/types/types.ts attendance
// Pour surcharger un type, définissez-le dans ./types.ts (jamais écrasé).

import { getOrgTodayAbsences, getClassAttendanceRates, getAttendanceReport, getTeacherAttendanceOverview, recordAttendance, createAttendance, confirmAttendance, confirmAllAttendances, markScheduleAbsences, getScheduleAttendances, getStudentAttendances, getUserAttendance, getStudentAttendanceStatusCounts, getOrgStudentAttendanceRates, getStudentAttendanceSummary, getExpectedAttendees, getScheduleClosingRoster, getStudentTeacherAttendances } from './database'

export type GetOrgTodayAbsencesDto = Awaited<ReturnType<typeof getOrgTodayAbsences>>
export type GetClassAttendanceRatesDto = Awaited<ReturnType<typeof getClassAttendanceRates>>
export type GetAttendanceReportDto = Awaited<ReturnType<typeof getAttendanceReport>>
export type GetTeacherAttendanceOverviewDto = Awaited<ReturnType<typeof getTeacherAttendanceOverview>>
export type RecordAttendanceDto = Awaited<ReturnType<typeof recordAttendance>>
export type CreateAttendanceDto = Awaited<ReturnType<typeof createAttendance>>
export type ConfirmAttendanceDto = Awaited<ReturnType<typeof confirmAttendance>>
export type ConfirmAllAttendancesDto = Awaited<ReturnType<typeof confirmAllAttendances>>
export type MarkScheduleAbsencesDto = Awaited<ReturnType<typeof markScheduleAbsences>>
export type GetScheduleAttendancesDto = Awaited<ReturnType<typeof getScheduleAttendances>>
export type GetStudentAttendancesDto = Awaited<ReturnType<typeof getStudentAttendances>>
export type GetUserAttendanceDto = Awaited<ReturnType<typeof getUserAttendance>>
export type GetStudentAttendanceStatusCountsDto = Awaited<ReturnType<typeof getStudentAttendanceStatusCounts>>
export type GetOrgStudentAttendanceRatesDto = Awaited<ReturnType<typeof getOrgStudentAttendanceRates>>
export type GetStudentAttendanceSummaryDto = Awaited<ReturnType<typeof getStudentAttendanceSummary>>
export type GetExpectedAttendeesDto = Awaited<ReturnType<typeof getExpectedAttendees>>
export type GetScheduleClosingRosterDto = Awaited<ReturnType<typeof getScheduleClosingRoster>>
export type GetStudentTeacherAttendancesDto = Awaited<ReturnType<typeof getStudentTeacherAttendances>>
