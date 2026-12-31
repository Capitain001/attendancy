'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CACHE_KEYS } from '@/cache/client/key'
import { decideClassJoinAction } from '@/services/admission/actions'
import type { ClassJoinDecisionInput } from '@/services/admission/validation'
import { getClassRequestsAction } from '@/services/class-request/actions'

export function useClassRequests(classId: string) {
  const queryClient = useQueryClient()
  const queryKey = CACHE_KEYS.CLASS_REQUESTS.BY_CLASS(classId)

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const r = await getClassRequestsAction({ classId })
      if ('error' in r) throw new Error(r.error)
      return r.data
    },
    refetchOnWindowFocus: 'always',
  })

  const decide = useMutation({
    mutationFn: async (input: ClassJoinDecisionInput) => {
      const r = await decideClassJoinAction(input)
      if ('error' in r) throw new Error(r.error)
      return r.data
    },
    onSuccess: ({ warning }) => {
      if (warning) toast.warning(warning)
    },
    onError: (e) => toast.error(e.message),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: CACHE_KEYS.STUDENT_ENROLLMENTS.BY_CLASS(classId) }),
      ]),
  })

  const requests = query.data ?? []
  return {
    ...query,
    pending: requests.filter((r) => r.status === 'PENDING'),
    rejected: requests.filter((r) => r.status === 'REJECTED'),
    decide,
  }
}
