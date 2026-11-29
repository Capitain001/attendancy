//packages\cache\tests\connectivity.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  };
}

// Le module lit localStorage à l'import : chaque cas le recharge avec son propre stockage
async function load(initial: Record<string, string> = {}) {
  vi.resetModules();
  const storage = fakeStorage(initial);
  vi.stubGlobal("localStorage", storage);
  return { storage, mod: await import("../src/connectivity") };
}

afterEach(() => vi.unstubAllGlobals());

describe("interrupteur Internet", () => {
  it("est actif par défaut", async () => {
    const { mod } = await load();
    expect(mod.isInternetEnabled()).toBe(true);
  });

  it("relit son état persisté au démarrage", async () => {
    const { mod } = await load({ "attendancy-internet-enabled": "off" });
    expect(mod.isInternetEnabled()).toBe(false);
  });

  it("persiste le changement et prévient une seule fois chaque abonné et chaque effet", async () => {
    const { mod, storage } = await load();
    const listener = vi.fn();
    const effect = vi.fn();
    mod.subscribeInternet(listener);
    mod.registerInternetEffect(effect);
    effect.mockClear(); // l'appel initial est vérifié à part

    mod.setInternetEnabled(false);
    mod.setInternetEnabled(false); // inchangé : rien

    expect(mod.isInternetEnabled()).toBe(false);
    expect(storage.data.get("attendancy-internet-enabled")).toBe("off");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(effect).toHaveBeenCalledTimes(1);
    expect(effect).toHaveBeenCalledWith(false, false);

    mod.setInternetEnabled(true);
    expect(storage.data.get("attendancy-internet-enabled")).toBe("on");
  });

  it("applique un effet tout de suite avec l'état courant, puis cesse après désinscription", async () => {
    const { mod } = await load({ "attendancy-internet-enabled": "off" });
    const effect = vi.fn();
    const unregister = mod.registerInternetEffect(effect);
    expect(effect).toHaveBeenCalledWith(false, true);

    unregister();
    mod.setInternetEnabled(true);
    expect(effect).toHaveBeenCalledTimes(1);
  });

  it("reste utilisable quand le stockage est indisponible", async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("indisponible");
      },
      setItem: () => {
        throw new Error("indisponible");
      },
    });
    const mod = await import("../src/connectivity");
    expect(mod.isInternetEnabled()).toBe(true);
    expect(() => mod.setInternetEnabled(false)).not.toThrow();
    expect(mod.isInternetEnabled()).toBe(false);
  });
});
