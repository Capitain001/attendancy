//packages\auth\src\device\signing-key.ts
import * as ed from "@noble/ed25519";
import { base64ToBytes, bytesToBase64 } from "./base64";

// Clé de signature Ed25519, TEMPORAIREMENT par appareil (une seule entrée, sans userId) :
// le mode LAN pur n'a pas de userId et casserait avec une clé par utilisateur.
// TODO : remplacer par une clé par userId quand le LAN pur sera travaillé.
//
// V1 : la clé privée vit en localStorage, donc lisible par tout script de l'origine (une XSS
// suffirait à signer à notre place). WebCrypto n'offre pas Ed25519 sur les vieux WebView
// Android, d'où @noble/ed25519. Un stockage natif sécurisé pourra remplacer ce module sans
// toucher aux appelants : la clé privée ne sort jamais d'ici.
const SIGNING_KEY_STORAGE = "attendancy-device-signing-key-v1";
const PRIVATE_KEY_LENGTH = 32;

// Lit la clé privée, ou en crée une. Une valeur illisible ou de mauvaise taille est remplacée :
// le serveur signalera alors un `publicKeyMismatch` au prochain login (clé déjà enregistrée).
function loadOrCreatePrivateKey(): Uint8Array {
  const stored = localStorage.getItem(SIGNING_KEY_STORAGE);
  if (stored) {
    try {
      const bytes = base64ToBytes(stored);
      if (bytes.length === PRIVATE_KEY_LENGTH) return bytes;
    } catch {
      /* base64 invalide : on en recrée une */
    }
  }
  const created = ed.utils.randomSecretKey();
  localStorage.setItem(SIGNING_KEY_STORAGE, bytesToBase64(created));
  return created;
}

// Clé publique en base64, à envoyer au serveur (UserDevice.publicKey).
// Async : les variantes synchrones de noble exigent de configurer un SHA-512 à la main.
export async function getDevicePublicKey(): Promise<string> {
  return bytesToBase64(await ed.getPublicKeyAsync(loadOrCreatePrivateKey()));
}

// Signeur à injecter dans createChatSync({ sign }) ou createLanRoom({ sign }).
// La clé est lue à chaque signature, pas à la création : construire le signeur ne peut
// jamais échouer, une erreur de stockage ne remonte qu'au moment de signer.
export function createDeviceSigner(): (payload: Uint8Array) => Promise<string> {
  return async (payload) =>
    bytesToBase64(await ed.signAsync(payload, loadOrCreatePrivateKey()));
}
