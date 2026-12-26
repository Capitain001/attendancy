//packages\auth\src\actions\device.ts
import { api } from "../api";
import { getDeviceId, getDevicePublicKey, getUserApp } from "../device";

export type DeviceRegistration = "registered" | "keyMismatch" | "failed";

// Enregistre CET appareil (et sa clé de signature) pour l'utilisateur de la session courante.
// Appelé à la connexion, et à la demande de l'utilisateur quand le serveur ne connaît pas sa clé
// (base ou serveur changés depuis sa connexion). Ne lève jamais : le résultat dit ce qui s'est passé.
//   registered  : le serveur connaît maintenant la clé de cet appareil
//   keyMismatch : le serveur garde une AUTRE clé (rotation explicite nécessaire)
//   failed      : clé illisible, serveur injoignable ou refus
export async function registerCurrentDevice(userId: string): Promise<DeviceRegistration> {
  try {
    // Si la clé est indisponible (crypto ou stockage), l'appareil est enregistré sans clé :
    // publicKey est optionnelle côté serveur. La clé est celle de CET utilisateur sur cet appareil.
    let publicKey: string | undefined;
    try {
      publicKey = await getDevicePublicKey(userId);
    } catch (error) {
      console.warn("[device] clé d'appareil indisponible:", error);
    }

    const result = await api.registerDeviceAction({
      deviceId: getDeviceId(),
      publicKey,
      app: getUserApp(),
    });
    if ("error" in result) {
      console.warn("[device] appareil non enregistré:", result.error);
      return "failed";
    }
    if (result.data.publicKeyMismatch) {
      // Le serveur garde l'ancienne clé : les messages signés avec la nouvelle seront refusés
      // tant que l'appareil n'est pas ré-enrôlé par la rotation explicite.
      console.warn("[device] clé d'appareil différente de celle enregistrée");
      return "keyMismatch";
    }
    return publicKey ? "registered" : "failed";
  } catch (error) {
    console.warn("[device] appareil non enregistré:", error);
    return "failed";
  }
}
