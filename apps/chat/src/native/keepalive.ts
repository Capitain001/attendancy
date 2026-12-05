import { invoke } from '@tauri-apps/api/core'

export type KeepAliveStatus = {
  running: boolean
  notificationsEnabled: boolean
  batteryOptimized: boolean
}

export const tauriKeepAliveStatus = () => invoke<KeepAliveStatus | null>('lan_keepalive_status')
export const tauriOpenBatterySettings = () => invoke<void>('lan_open_battery_settings')
