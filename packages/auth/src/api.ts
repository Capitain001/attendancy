//packages\auth\src\api.ts
import type { ApiClient } from "@attendancy/types";
import { NetworkError } from "@attendancy/rpc/error";
import { isInternetEnabled } from "@attendancy/cache";
import { getToken } from "./session";
import { supabase } from "./supabase";
import { API_URL } from "./url";
import { reportReachable, reportUnreachable } from "./reachability";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const reviver = (_: string, v: unknown) =>
  typeof v === "string" && ISO.test(v) ? new Date(v) : v;
// L'inscription est le seul appel RPC desktop accessible sans session.
const PUBLIC_ACTIONS = new Set(["signupPersonalDesktopAction"]);

// Interrupteur Internet coupé : aucun trafic. Ce n'est pas une panne du backend (donc pas de
// reportUnreachable), mais l'appelant voit la même erreur réseau : le moteur du chat laisse
// alors les messages en attente.
const internetOff = () => new NetworkError("Internet désactivé");

function send(action: string, input: unknown, token?: string) {
  // Vérifié aussi ici : l'interrupteur peut être coupé entre la lecture du jeton et l'envoi
  if (!isInternetEnabled()) return Promise.reject(internetOff());
  return fetch(`${API_URL}/api/rpc/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: input === undefined ? undefined : JSON.stringify(input),
  }).then(
    (res) => {
      // Une réponse HTTP, quel que soit son statut, prouve que le backend est joignable
      reportReachable();
      return res;
    },
    () => {
      // Échec réseau : alimente l'indicateur hors ligne (reachability.ts)
      reportUnreachable();
      throw new NetworkError("Réseau indisponible");
    },
  );
}

export const api = new Proxy(
  {},
  {
    get: (_, action: string) => async (input?: unknown) => {
      // Avant même de lire le jeton : getToken peut déclencher un renouvellement de session
      if (!isInternetEnabled()) throw internetOff();

      const token = await getToken();
      if (!token && !PUBLIC_ACTIONS.has(action))
        return { error: "Not authenticated" };

      let res = await send(action, input, token ?? undefined);

      if (res.status === 401 && token) {
        // un seul refresh, un seul rejeu
        const { data, error } = await supabase.auth.refreshSession();
        if (error || !data.session) return { error: "Not authenticated" };
        res = await send(action, input, data.session.access_token);
      }

      return JSON.parse(await res.text(), reviver);
    },
  },
) as ApiClient;
