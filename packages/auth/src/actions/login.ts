//packages\auth\src\actions\login.ts
import { supabase } from "../supabase";
import { registerCurrentDevice } from "./device";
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

  // Le résultat n'empêche jamais la connexion : il est consigné par registerCurrentDevice
  await registerCurrentDevice(data.user.id);

  return null;
}