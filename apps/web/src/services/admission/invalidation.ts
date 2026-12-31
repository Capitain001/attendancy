// src/services/admission/invalidation.ts
import 'server-only'

import { invalidateEvent } from '@/cache/server/graph'

export async function invalidateAdmission({
  orgId,
  classId,
  userId,
  enrolled,
}: {
  orgId: string
  classId: string
  userId: string
  enrolled: boolean
}) {
  await invalidateEvent('CLASS_REQUEST_CHANGED', orgId, classId)
  if (!enrolled) return

  await Promise.all([
    invalidateEvent('USER_ORGANIZATION_STATUS_CHANGED', orgId, userId),
    invalidateEvent('STUDENT_ENROLLMENT_CREATED', orgId, classId),
    invalidateEvent('STUDENT_ENROLLED', orgId, classId),
  ])
}
