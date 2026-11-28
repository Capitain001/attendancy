//apps\chat\src\lan\useLan.ts
import { useCallback, useSyncExternalStore } from 'react'
import type { LanRoom, LanRoomState } from '@attendancy/chat'
import { getSession, subscribeSession } from './session'

export const useLanSession = () => useSyncExternalStore(subscribeSession, getSession)

// État du salon : null sans salon ouvert. Les fonctions passées à useSyncExternalStore sont
// stables tant que le salon ne change pas.
export function useRoomState(room: LanRoom | null): LanRoomState | null {
  const subscribe = useCallback((cb: () => void) => (room ? room.subscribe(cb) : () => {}), [room])
  const snapshot = useCallback(() => (room ? room.getState() : null), [room])
  return useSyncExternalStore(subscribe, snapshot)
}
