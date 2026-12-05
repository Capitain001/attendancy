//packages\auth\src\device\signing-key.ts
import * as ed from "@noble/ed25519";
import { base64ToBytes, bytesToBase64 } from "./base64";

// Clé de signature Ed25519, UNE PAR UTILISATEUR sur cet appareil. Le salon LAN pur (/lan) n'a
// pas de compte et ne signe jamais : il n'a donc pas besoin de clé, et ne passe pas par ici.
// Deux comptes qui partagent un même appareil ont chacun la leur : avec une clé commune,
// l'un pourrait signer au nom de l'autre, alors que la signature est la seule preuve d'auteur
// d'un message relayé par un pont.
//
// V1 : la clé privée vit en localStorage, donc lisible par tout script de l'origine (une XSS
// suffirait à signer à notre place). WebCrypto n'offre pas Ed25519 sur les vieux WebView
// Android, d'où @noble/ed25519. Un stockage natif sécurisé pourra remplacer ce module sans
// toucher aux appelants : la clé privée ne sort jamais d'ici.
const SIGNING_KEY_PREFIX = "attendancy-user-signing-key-v1:";
const PRIVATE_KEY_LENGTH = 32;

function storageKey(userId: string): string {
  return `${SIGNING_KEY_PREFIX}${userId}`;
}

// Lit la clé privée de l'utilisateur, ou en crée une. Une valeur illisible ou de mauvaise taille
// est remplacée : le serveur signalera alors un `publicKeyMismatch` au prochain login (clé déjà
// enregistrée).
function loadOrCreatePrivateKey(userId: string): Uint8Array {
  const key = storageKey(userId);
  const stored = localStorage.getItem(key);
  if (stored) {
    try {
      const bytes = base64ToBytes(stored);
      if (bytes.length === PRIVATE_KEY_LENGTH) return bytes;
    } catch {
      /* base64 invalide : on en recrée une */
    }
  }
  const created = ed.utils.randomSecretKey();
  localStorage.setItem(key, bytesToBase64(created));
  return created;
}

// Clé publique de l'utilisateur sur cet appareil, en base64, à envoyer au serveur
// (UserDevice.publicKey, unique par couple utilisateur et appareil).
// Async : les variantes synchrones de noble exigent de configurer un SHA-512 à la main.
export async function getDevicePublicKey(userId: string): Promise<string> {
  return bytesToBase64(await ed.getPublicKeyAsync(loadOrCreatePrivateKey(userId)));
}

// Signeur à injecter dans createChatSync({ sign }) ou createLanRoom({ sign }).
// La clé est lue à chaque signature, pas à la création : construire le signeur ne peut
// jamais échouer, une erreur de stockage ne remonte qu'au moment de signer.
export function createDeviceSigner(userId: string): (payload: Uint8Array) => Promise<string> {
  return async (payload) =>
    bytesToBase64(await ed.signAsync(payload, loadOrCreatePrivateKey(userId)));
}