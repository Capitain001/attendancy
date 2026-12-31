'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CACHE_KEYS } from '@/cache/client/key'
import {
  closeClassAccessAction,
  getClassAccessAction,
  openClassAccessAction,
  renewClassAccessAction,
  setClassAccessApprovalAction,
} from '@/services/class-access/actions'

async function unwrapAction<T>(result: Promise<{ data: T } | { error: string }>) {
  const res = await result
  if ('error' in res) throw new Error(res.error)
  return res.data
}

export function useClassAccess(classId: string) {
  const queryClient = useQueryClient()
  const queryKey = CACHE_KEYS.CLASS_ACCESS.BY_CLASS(classId)

  const query = useQuery({
    queryKey,
    queryFn: () => unwrapAction(getClassAccessAction({ classId })),
  })

  const mutationOptions = {
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  }

  const setOpen = useMutation({
    mutationFn: (open: boolean) =>
      unwrapAction(open ? openClassAccessAction({ classId }) : closeClassAccessAction({ classId })),
    ...mutationOptions,
  })
  const setApproval = useMutation({
    mutationFn: (requiresApproval: boolean) =>
      unwrapAction(setClassAccessApprovalAction({ classId, requiresApproval })),
    ...mutationOptions,
  })
  const renewCode = useMutation({
    mutationFn: () => unwrapAction(renewClassAccessAction({ classId })),
    ...mutationOptions,
  })

  return {
    ...query,
    setOpen,
    setApproval,
    renewCode,
    isSaving: setOpen.isPending || setApproval.isPending || renewCode.isPending,
  }
}
