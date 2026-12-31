'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CACHE_KEYS } from '@/cache/client/key'
import { CLASS_ACCESS_SIGNAL_EVENT, classAccessTopic } from '@/services/admission/constants'
import { supabase } from '@/utils/supabase/client'

export function useClassAccessSignal(classId: string) {
  const queryClient = useQueryClient()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    // Non relancé à chaque ping : un flux de scans ne repousse pas l'affichage.
    const refresh = () => {
      timer ??= setTimeout(() => {
        timer = undefined
        queryClient.invalidateQueries({ queryKey: CACHE_KEYS.CLASS_REQUESTS.BY_CLASS(classId) })
        queryClient.invalidateQueries({ queryKey: CACHE_KEYS.STUDENT_ENROLLMENTS.BY_CLASS(classId) })
      }, 400)
    }
    const channel = supabase
      .channel(classAccessTopic(classId))
      .on('broadcast', { event: CLASS_ACCESS_SIGNAL_EVENT }, refresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') refresh() // rattrape les pings perdus
      })

    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
  }, [classId, queryClient])
}
