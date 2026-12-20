// Stub de next/navigation pour apps/teacher : les composants web partagés appellent useRouter().push,
// on le branche sur TanStack Router (import différé dans les fonctions : router.ts importe les routes,
// qui importent ces composants, donc un import direct au chargement serait circulaire).
import { router } from "../router";

export function useParams<T = Record<string, string>>(): T {
  return {} as T;
}

export function useRouter() {
  return {
    push: (url: string) => void router.navigate({ to: url }),
    replace: (url: string) => void router.navigate({ to: url, replace: true }),
    back: () => router.history.back(),
    forward: () => router.history.forward(),
    refresh: () => void router.invalidate(),
  };
}

export function usePathname(): string {
  return window.location.pathname;
}

export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}
