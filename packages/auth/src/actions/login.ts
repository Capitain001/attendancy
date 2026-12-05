//packages\auth\src\actions\login.ts
import { supabase } from "../supabase";
import { api } from "../api";
import { getDeviceId, getDevicePublicKey } from "../device";
import { AUTH_CACHE_KEYS } from "../cache";
import { claimLocalData, queryClient } from "@attendancy/cache";

export async function login({
  email,
  password,
}: {
  email: string;
  password: string;
}) {
  queryClient.removeQueries({ queryKey: AUTH_CACHE_KEYS.CURRENT_USER_ROOT });
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) return "Email ou mot de passe incorrect";
  // avant le premier écran : un autre utilisateur ne voit jamais le cache du précédent
  await claimLocalData(data.user.id);

  try {
    // Si la clé est indisponible (crypto ou stockage), la connexion continue et l'appareil
    // est enregistré sans clé : publicKey est optionnelle côté serveur.
    // La clé est celle de CET utilisateur sur cet appareil (une par compte, jamais partagée).
    let publicKey: string | undefined;
    try {
      publicKey = await getDevicePublicKey(data.user.id);
    } catch (error) {
      console.warn("[login] clé d'appareil indisponible:", error);
    }

    const result = await api.registerDeviceAction({
      deviceId: getDeviceId(),
      publicKey,
    });
    if ("error" in result) {
      console.warn("[login] appareil non enregistré:", result.error);
    } else if (result.data.publicKeyMismatch) {
      // Le serveur garde l'ancienne clé : les messages signés avec la nouvelle seront refusés
      // tant que l'appareil n'est pas ré-enrôlé par la rotation explicite.
      console.warn("[login] clé d'appareil différente de celle enregistrée");
    }
  } catch (error) {
    console.warn("[login] appareil non enregistré:", error);
  }

  return null;
}