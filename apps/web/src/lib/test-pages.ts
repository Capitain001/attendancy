// src/lib/test-pages.ts
// Règle d'accès aux pages de test (/test/**). Serveur uniquement.
import 'server-only'

// Jamais en production (les déploiements de prévisualisation comptent comme production)
export function testPagesAllowed() {
  return process.env.NODE_ENV !== 'production'
}

// /test/auth crée des comptes avec la clé service_role : activation explicite en plus
export function authTestAllowed() {
  return testPagesAllowed() && process.env.AUTH_TEST === '1'
}
