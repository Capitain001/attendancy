//packages\cache\tests\client.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

// Branchement de onlineManager sur l'interrupteur : le cas qui compte est que l'événement
// « online » du navigateur ne réactive pas les requêtes quand Internet est coupé.
const handlers = new Map<string, () => void>();
let deviceOnline = true;

beforeEach(() => {
  handlers.clear();
  deviceOnline = true;
  vi.resetModules();
  vi.stubGlobal("window", { addEventListener: (type: string, fn: () => void) => handlers.set(type, fn) });
  vi.stubGlobal("navigator", {
    get onLine() {
      return deviceOnline;
    },
  });
});

async function load(stored: Record<string, string> = {}) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored[key] ?? null,
    setItem: () => {},
  });
  const { onlineManager } = await import("@tanstack/react-query");
  await import("../src/client");
  const connectivity = await import("../src/connectivity");
  return { onlineManager, connectivity };
}

describe("onlineManager et interrupteur Internet", () => {
  it("est en ligne au démarrage quand l'appareil l'est et que l'interrupteur est actif", async () => {
    const { onlineManager } = await load();
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("démarre hors ligne quand Internet est coupé", async () => {
    const { onlineManager } = await load({ "attendancy-internet-enabled": "off" });
    expect(onlineManager.isOnline()).toBe(false);
  });

  it("l'interrupteur coupe puis rétablit, et l'événement « online » ne le contourne pas", async () => {
    const { onlineManager, connectivity } = await load();

    connectivity.setInternetEnabled(false);
    expect(onlineManager.isOnline()).toBe(false);

    deviceOnline = true;
    handlers.get("online")?.();
    expect(onlineManager.isOnline()).toBe(false);

    connectivity.setInternetEnabled(true);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("l'appareil sans réseau reste hors ligne même avec Internet autorisé", async () => {
    const { onlineManager } = await load();
    deviceOnline = false;
    handlers.get("offline")?.();
    expect(onlineManager.isOnline()).toBe(false);
    deviceOnline = true;
    handlers.get("online")?.();
    expect(onlineManager.isOnline()).toBe(true);
  });
});
