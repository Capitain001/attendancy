//apps\web\src\hooks\data\channels\keys.ts
import { getEntityQueryKey } from '@/hooks/entity/useEntity'

export const channelsKey = (channelId: string) => getEntityQueryKey('channels', { channelId })
