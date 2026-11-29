//packages\cache\src\client.ts
import { QueryClient, onlineManager } from "@tanstack/react-query";
import { NetworkError } from "@attendancy/rpc/error";
import { isInternetEnabled, subscribeInternet } from "./connectivity";

// « En ligne » = l'appareil a une interface réseau ET l'utilisateur n'a pas coupé Internet.
const syncOnline = () => onlineManager.setOnline(navigator.onLine && isInternetEnabled());

// L'écouteur par défaut de onlineManager est neutralisé : son événement « online » réactiverait
// les requêtes malgré l'interrupteur. Tout passe par syncOnline, qui écoute le navigateur ET
// l'interrupteur, et ne se désinscrit jamais (l'écouteur par défaut se coupe sans abonné).
onlineManager.setEventListener(() => undefined);
window.addEventListener("online", syncOnline);
window.addEventListener("offline", syncOnline);
subscribeInternet(syncOnline);

// Selon la version, onlineManager se croit en ligne tant qu'il ne reçoit pas d'événement
// "offline". Si l'app est lancée sans réseau (ou avec Internet coupé), aucun événement
// n'arrive : il se tromperait. On l'aligne donc sur l'état réel au démarrage.
syncOnline();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: Infinity, // jamais d'expiration : le cache reste lisible tant que l'utilisateur n'est pas déconnecté
      staleTime: 60_000, // périmé = rafraîchi en arrière-plan quand le réseau est là, l'affichage n'est pas retiré
      retry: (count, error) => !(error instanceof NetworkError) && count < 2,
    },
  },
});
