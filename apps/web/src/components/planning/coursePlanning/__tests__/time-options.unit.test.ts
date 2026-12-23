import { describe, expect, it } from "vitest";
import { buildTimeOptions } from "../timeRange";

describe("buildTimeOptions", () => {
  it("s'arrête à 23:45 quand la grille va jusqu'à 24 h", () => {
    expect(buildTimeOptions(0, 24).at(-1)?.value).toBe("23:45");
  });

  it("garde le dernier quart d'heure d'une grille plus courte", () => {
    expect(buildTimeOptions(8, 20).at(-1)?.value).toBe("20:45");
  });
});
