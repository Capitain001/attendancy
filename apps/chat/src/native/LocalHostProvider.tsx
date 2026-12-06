import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { createLocalHostTransport } from '@attendancy/chat'
import { useChatSync } from '@/modules/chat'
import { ROOM_SESSION_ID } from '../lan/constants'
import { startBridge } from '../lan/bridge'
import { tauriHostBridge, tauriHub } from './host'

// Le transport local de l'hôte vit aussi longtemps que le RELAIS, pas que la page /local :
// l'hôte écrit depuis /channels, et ses messages doivent partir en direct vers les appareils.
// Ce fournisseur est monté dans le layout (sous ChatSyncProvider). Il rattache le transport
// quand un relais tourne déjà au démarrage (rechargement de la webview) ; la page /local le
// rattache à l'ouverture d'une séance et le détache à sa fermeture.
// Le pont (descente du serveur vers le relais) suit la même vie : il démarre et s'arrête avec le transport.

type LocalHost = {
  // Idempotent : sans effet si le transport est déjà rattaché
  attach: () => void
  detach: () => void
}

const LocalHostContext = createContext<LocalHost | null>(null)
export const useLocalHost = () => useContext(LocalHostContext)

export function LocalHostProvider({
  userId,
  orgId,
  channelIds,
  children,
}: {
  userId: string
  orgId?: string
  // Canaux de l'hôte : ce que le pont lit sur le serveur
  channelIds: string[]
  children: ReactNode
}) {
  const sync = useChatSync()
  const engine = sync?.engine
  const detachRef = useRef<(() => void) | null>(null)

  // Lue à chaque cycle du pont : la liste des canaux change sans relancer le pont
  const channelIdsRef = useRef(channelIds)
  useEffect(() => {
    channelIdsRef.current = channelIds
  }, [channelIds])

  const detach = useCallback(() => {
    detachRef.current?.()
    detachRef.current = null
  }, [])

  const attach = useCallback(() => {
    // Hors Tauri (vite seul), pas de relais : rien à rattacher
    if (!engine || !isTauri() || detachRef.current) return
    const detachTransport = engine.attach(createLocalHostTransport(tauriHostBridge, { hostUserId: userId }))
    // L'identité de l'hôte : le pont n'a pas à remonter au serveur ses propres messages
    const stopBridge = startBridge(() => channelIdsRef.current, userId, orgId)
    detachRef.current = () => {
      detachTransport()
      stopBridge()
    }
  }, [engine, userId, orgId])

  // Au démarrage : un relais déjà ouvert (rechargement) reçoit son transport sans repasser par
  // /local. Le relais du salon public (/lan) est exclu : il n'appartient pas au chat en ligne.
  // Au démontage (déconnexion, autre utilisateur) : détaché. Le moteur ou l'utilisateur
  // qui change recrée ce transport avec la nouvelle identité.
  useEffect(() => {
    if (!engine || !isTauri()) return
    let cancelled = false
    void tauriHub
      .current()
      .then((current) => {
        if (!cancelled && current && current.sessionId !== ROOM_SESSION_ID) attach()
      })
      .catch(() => {})
    return () => {
      cancelled = true
      detach()
    }
  }, [engine, attach, detach])

  const value = useMemo(() => ({ attach, detach }), [attach, detach])
  return <LocalHostContext.Provider value={value}>{children}</LocalHostContext.Provider>
}
