import { describe, expect, it, vi } from "vitest";
import { createPushTokenSync } from "./push-token-sync";

const noWait = () => Promise.resolve();

describe("createPushTokenSync", () => {
  it("sends a token once per user until reset", async () => {
    const save = vi.fn().mockResolvedValue({});
    const sync = createPushTokenSync(save, noWait);
    await sync.send("u", "a");
    await sync.send("u", "a");
    expect(save).toHaveBeenCalledTimes(1);

    await sync.send("u", "b");
    sync.reset();
    await sync.send("u", "b");
    expect(save).toHaveBeenCalledTimes(3);
  });

  it("retries while the device is not registered yet", async () => {
    const save = vi.fn().mockResolvedValueOnce({ error: "non autorisé" }).mockResolvedValue({});
    expect(await createPushTokenSync(save, noWait).send("u", "a")).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("stops retrying after a logout", async () => {
    const save = vi.fn().mockResolvedValue({ error: "non autorisé" });
    const sync = createPushTokenSync(save, async () => sync.reset());
    expect(await sync.send("u", "a")).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
