//apps/chat/src/lan/RoomQr.tsx
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

// QR de l'adresse du salon (« ip:port »), pour la montrer à un autre appareil sans la dicter.
// Généré en image (data URL) : aucun HTML injecté. Fond blanc imposé : un lecteur de QR exige un
// fort contraste clair, même en thème sombre.
export function RoomQr({ value, size = 168 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setSrc(url)
      })
      .catch(() => {
        // Le QR n'est qu'une aide : l'adresse en clair reste affichée à côté
        if (!cancelled) setSrc(null)
      })
    return () => {
      cancelled = true
    }
  }, [value, size])

  if (!src) return null
  return (
    <div className="self-start rounded-xl bg-white p-2">
      <img src={src} width={size} height={size} alt={`QR de l'adresse du salon : ${value}`} />
    </div>
  )
}
