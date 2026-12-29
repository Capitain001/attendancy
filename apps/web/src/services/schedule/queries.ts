// src/services/schedule/queries.ts

// Factory pure réutilisable côté serveur (prefetch) ET client (hook).
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { getTeacherDailyScheduleAction } from '@/services/schedule/actions'

import { CACHE_KEYS, QUERY_PRESETS } from '@/cache/client/key'


export interface GetTeacherDailyScheduleParams {
  teacherId?: string;
  /** Format ISO : yyyy-MM-dd */
  dayKey?: string;
}

//tache recente :a auditer
/**
 * Charge les séances d'un enseignant pour une date donnée (`dayKey`).
 * Clé cache : `CACHE_KEYS.SCHEDULES.BY_TEACHER.BY_DAY` (`["schedules", "by-teacher", teacherId, dayKey]`)
 * Preset : `QUERY_PRESETS.SESSION`
 */


export function teacherDailyScheduleQuery(params: GetTeacherDailyScheduleParams = {}) {
  const { teacherId, dayKey } = params
  return {
    queryKey: CACHE_KEYS.SCHEDULES.BY_TEACHER.BY_DAY({ teacherId, dayKey }),
    queryFn: async () => {
      const res = await getTeacherDailyScheduleAction(dayKey ? { dayKey } : undefined)
      if ('error' in res && res.error) throw new AppError({ message: res.error, code: ERROR_CODES.BAD_REQUEST })
      return res.data ?? []
    },
    ...QUERY_PRESETS.SESSION,
  }
}