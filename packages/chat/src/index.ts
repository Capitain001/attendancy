//packages/chat/src/index.ts
export * from './types'
export * from './limits'
export * from './store'
export * from './outbox'
export * from './inbox'
export * from './merge'
export * from './engine'
export * from './pairing'
export * from './lan-transport'
export { createTauriWebSocketCtor } from './tauri-websocket'
export type { TauriConnection, TauriMessage, TauriWebSocketPlugin } from './tauri-websocket'
export { createLocalHostTransport } from './local-host-transport'
export type { HostBridge, LocalHostOptions } from './local-host-transport'
export type { WebSocketCtor } from './lan-transport'
export { sanitizeEnvelope } from './envelope'
export { signingPayload, signEnvelope, type SignedFields, type Signer } from './signature'
export { createBridgeDown } from './bridge-down'
export type {
  BridgeDown,
  BridgeDownDeps,
  BridgeEvent,
  BridgeOutcome,
  BridgePage,
  BridgeRequest,
  BridgeSignal,
} from './bridge-down'
export { createBridgeUp } from './bridge-up'
export type { BridgeUp, BridgeUpDeps, BridgeUpEvent, BridgeUpResult, BridgeUpVerdict } from './bridge-up'
export { envelopeVolume } from './volume'
export type { TransportTrace } from './trace'
export { parseLanAddress, type LanAddress } from './lan-address'
export {
  createLanRoom,
  type JournalEntry,
  type LanRoom,
  type LanRoomState,
  type RoomEvent,
  type RoomMessage,
  type RoomStats,
} from './lan-room'
