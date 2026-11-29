// src/hooks/chat/useOnline.ts
import { useSyncExternalStore } from 'react'
import { onlineManager } from '@tanstack/react-query'

// « En ligne » au sens de TanStack Query : l'appareil a un réseau ET Internet n'est pas coupé par
// l'utilisateur (côté app Tauri, l'interrupteur pilote onlineManager). Lu ici plutôt que dans
// @attendancy/cache, qui touche au navigateur à l'import et ne doit pas être chargé côté serveur.
const subscribe = (onChange: () => void) => onlineManager.subscribe(() => onChange())

// true côté serveur : le rendu serveur n'ouvre aucune connexion de toute façon
export const useOnline = () => useSyncExternalStore(subscribe, () => onlineManager.isOnline(), () => true)
