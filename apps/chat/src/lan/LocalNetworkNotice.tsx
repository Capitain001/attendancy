//apps/chat/src/lan/LocalNetworkNotice.tsx
import { typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { describeLocalNetworkNotice, type LocalNetworkNoticeContent } from './local-network-notice'
import { useLocalNetworkAccess } from './useLocalNetworkAccess'

// Un avis d'erreur est une alerte (lue tout de suite) ; une information reste un simple état
const PRESENTATION: Record<LocalNetworkNoticeContent['tone'], { role: 'alert' | 'status'; className: string }> = {
  error: { role: 'alert', className: cn(typography.small, 'text-destructive') },
  info: { role: 'status', className: cn(typography.xsmall, 'text-foreground/60') },
}

export function LocalNetworkNotice() {
  const notice = describeLocalNetworkNotice(useLocalNetworkAccess())
  if (!notice) return null
  const { role, className } = PRESENTATION[notice.tone]
  return (
    <p role={role} className={className}>
      {notice.text}
    </p>
  )
}
