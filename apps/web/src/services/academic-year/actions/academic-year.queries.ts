// src/services/academic-year/actions/academic-year.queries.ts
'use server'
import { buildError } from '@/utils/server/error'
import { authAccess } from '@/services/auth'
import { ERRORS } from '@/config'
import { getAcademicYears, getCurrentYear } from '../database'

export async function getAcademicYearsAction() {
  try {
    const auth = await authAccess()
    if (!auth.data) return { error: auth.error }
    const { orgId } = auth.data
    return { data: await getAcademicYears(orgId) }
  } catch (e) {
    return buildError(e)
  }
}

export async function getCurrentYearAction() {
  try {
    const auth = await authAccess()
    if (!auth.data) return { error: auth.error }
    const { orgId } = auth.data
    return { data: await getCurrentYear(orgId) }
  } catch (e) {
    return buildError(e)
  }
}
