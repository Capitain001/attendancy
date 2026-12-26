// src/services/device/validation.ts
import * as v from 'valibot'

export const deviceIdInputSchema = v.object({
  deviceId: v.pipe(v.string(), v.minLength(8, 'deviceId invalide'), v.maxLength(200)),
})
export type DeviceIdInput = v.InferInput<typeof deviceIdInputSchema>

// Clé publique Ed25519 en base64 standard : 32 octets = 43 caractères + 1 "=" de padding.
// Le regex fixe exactement cette forme, donc une chaîne quelconque est refusée.
export const publicKeySchema = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z0-9+/]{43}=$/, 'Clé publique invalide'),
)

// Application cliente, déclarée par le client : sert à router un envoi, jamais à autoriser.
export const userAppSchema = v.picklist(['TEACHER', 'CHAT', 'DESKTOP'], 'Application inconnue')
export type UserAppValue = v.InferOutput<typeof userAppSchema>

// Enregistrement à la connexion : deviceId + clé publique optionnelle.
// Schéma distinct de deviceIdInputSchema pour que endSessionAction n'accepte pas de clé.
export const registerDeviceInputSchema = v.object({
  deviceId: deviceIdInputSchema.entries.deviceId,
  publicKey: v.optional(publicKeySchema),
  app: v.optional(userAppSchema),
})
export type RegisterDeviceInput = v.InferInput<typeof registerDeviceInputSchema>

export const captureLoginDeviceSchema = v.object({
  userId: v.pipe(v.string(), v.uuid('ID invalide')),
  // Généré côté serveur (cookie posé par le middleware) — pas un UUID
  // Postgres, juste un identifiant opaque (cf. Invitation.token).
  deviceId: deviceIdInputSchema.entries.deviceId,
  authSessionId: v.optional(v.string()), // claim session_id du JWT, best-effort
  // Absente pour le flux cookie (captureLoginDevice) : seul le client natif la fournit
  publicKey: v.optional(publicKeySchema),
  // Absente pour un navigateur
  app: v.optional(userAppSchema),
})
export type CaptureLoginDeviceInput = v.InferInput<typeof captureLoginDeviceSchema>
export type CaptureLoginDeviceOutput = v.InferOutput<typeof captureLoginDeviceSchema>

// Token FCM d'une installation : envoyé après la connexion et à chaque renouvellement
export const setPushTokenSchema = v.object({
  deviceId: deviceIdInputSchema.entries.deviceId,
  token: v.pipe(v.string(), v.minLength(1, 'Token invalide'), v.maxLength(4096, 'Token invalide')),
  app: userAppSchema,
})
export type SetPushTokenInput = v.InferInput<typeof setPushTokenSchema>

export const endSessionOnLogoutSchema = v.object({
  userId: v.pipe(v.string(), v.uuid('ID invalide')),
  deviceId: deviceIdInputSchema.entries.deviceId,
})
export type EndSessionOnLogoutInput = v.InferInput<typeof endSessionOnLogoutSchema>

export const revokeSessionSchema = v.object({
  sessionId: v.pipe(v.string(), v.uuid('ID invalide')),
})
export type RevokeSessionInput = v.InferInput<typeof revokeSessionSchema>

export const revokeDeviceSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')), // id interne UserDevice.id, pas le cookie
})
export type RevokeDeviceInput = v.InferInput<typeof revokeDeviceSchema>

export const updateDeviceLabelSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')),
  label: v.nullable(v.pipe(v.string(), v.maxLength(50, 'Nom trop long (50 car. max)'))),
})
export type UpdateDeviceLabelInput = v.InferInput<typeof updateDeviceLabelSchema>

export const setDeviceTrustedSchema = v.object({
  deviceId: v.pipe(v.string(), v.uuid('ID invalide')),
  isTrusted: v.boolean(),
})
export type SetDeviceTrustedInput = v.InferInput<typeof setDeviceTrustedSchema>