// src/services/class-request/server.ts
import 'server-only'

// Primitives transactionnelles pour admission.
export { createClassRequest, decideClassRequest, getClassRequestById, getClassRequestStatus } from './database'
