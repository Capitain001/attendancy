const DEVICE_ID_KEY = 'attendancy-device-id'

export function getDeviceId(): string {
  const current = localStorage.getItem(DEVICE_ID_KEY)
  if (current) return current

  //fallback si besoin crypto.getRandomValues crypto.getRandomValues quand crypto.randomUUID est absent (indispensable si un invité ouvre le chat LAN en HTTP depuis un navigateur mobile).
  const deviceId = crypto.randomUUID()
  localStorage.setItem(DEVICE_ID_KEY, deviceId)
  return deviceId
}
