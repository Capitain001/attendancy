//packages\chat\src\trace.ts
// Événements internes d'un transport, pour l'inspecteur du salon LAN. Purement informatifs :
// aucun comportement n'en dépend. Durées en millisecondes.
export type TransportTrace =
  | { kind: 'connecting'; attempt: number }
  | { kind: 'welcome'; backlog: number; omitted: number; peers: number | null }
  | { kind: 'reject'; reason: string; id: string | null; retryAfter: number | null }
  | { kind: 'dropped'; cause: 'closed' | 'silence' }
  | { kind: 'reconnect'; attempt: number; delay: number }
  | { kind: 'fatal'; reason: string }
  | { kind: 'snapshot'; count: number }
  | { kind: 'resync' }
