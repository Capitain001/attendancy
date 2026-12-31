import { describe, expect, it } from "vitest";
import { resolveRequestsShortcutLabel } from "./class-roster-views";

describe("resolveRequestsShortcutLabel", () => {
  it.each([
    [0, 0, null],
    [2, 1, null],
    [2, 0, "Demandes (2)"],
    [1, 2, "Demandes (1)"],
  ])("%i demande(s), vue %i", (count, view, expected) => {
    expect(resolveRequestsShortcutLabel(count, view)).toBe(expected);
  });
});
