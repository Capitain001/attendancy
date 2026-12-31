import type { ClassRequestStatus } from '@/generated/prisma/browser'
import type { DECIDABLE_FROM } from './policy'

export * from './generated.types'

export type CreateClassRequestData = {
  classId: string
  orgId: string
  userId: string
  status: Extract<ClassRequestStatus, 'PENDING' | 'ACCEPTED'>
}

export type DecideClassRequestData = {
  classRequestId: string
  orgId: string
  decidedById: string
  status: keyof typeof DECIDABLE_FROM
}
