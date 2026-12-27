// src/app/test/notif/page.tsx
import { getFcmTestStatusAction } from './actions'
import { FcmTestClient } from './FcmTestClient'

export const dynamic = 'force-dynamic'

export default async function TestNotifPage() {
  const status = await getFcmTestStatusAction()
  return <FcmTestClient initialStatus={status} />
}
