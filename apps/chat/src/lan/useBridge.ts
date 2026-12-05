//apps/chat/src/lan/useBridge.ts
import { useSyncExternalStore } from 'react'
import { getBridge, subscribeBridge } from './bridge'

// État du pont (voir bridge.ts) pour les composants : interrupteur, phase, compteurs.
export const useBridge = () => useSyncExternalStore(subscribeBridge, getBridge, getBridge)
