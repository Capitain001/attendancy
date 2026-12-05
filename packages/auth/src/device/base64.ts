// Base64 standard AVEC padding (pas base64url) : c'est le format attendu par
// publicKeySchema côté serveur (32 octets = 43 caractères + "=") et celui que l'étape 3
// décodera avec Buffer.from(valeur, 'base64'). Réservé aux petites charges (clé, signature).
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// Lève une exception si la chaîne n'est pas du base64 valide : l'appelant décide quoi faire
export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
