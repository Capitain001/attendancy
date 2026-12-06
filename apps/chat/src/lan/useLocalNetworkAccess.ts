//apps/chat/src/lan/useLocalNetworkAccess.ts
import { useEffect, useState } from 'react'
import { tauriLocalNetworkAccess, type LocalNetworkAccess } from '../native/platform-capabilities'

// Autorisation « réseau local » de l'appareil : lue à l'ouverture, puis au retour au premier
// plan (l'utilisateur peut la changer dans les réglages du système). `notRequired` tant que la
// lecture n'a pas répondu, et hors de l'app Tauri : aucun avis ne s'affiche dans ces cas.
export function useLocalNetworkAccess(): LocalNetworkAccess {
  const [access, setAccess] = useState<LocalNetworkAccess>('notRequired')

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      void tauriLocalNetworkAccess()
        .then((next) => {
          if (!cancelled) setAccess(next)
        })
        .catch(() => {})
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return access
}
